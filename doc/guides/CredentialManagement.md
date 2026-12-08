<flow name="CredentialManagement" category="DOC/GUIDE" spid="foam" description="How FOAM models credentials and resolves secrets through vaults; wiring LLM and embedding providers." keywords="credentials,vault,apikey,llm,embedding,knowledge"/>

# Credentials & Vaults

This document describes how FOAM models **credentials**, how their secrets are resolved through
**vaults**, and how foam3's LLM and embedding providers are wired to their credentials.

- [Credentials](#credentials)
  - [The base model](#the-base-model)
  - [APIKeyCredential](#apikeycredential)
  - [The credential family](#the-credential-family)
- [Vaults](#vaults)
  - [How a credential uses a vault](#how-a-credential-uses-a-vault)
  - [The vault interface](#the-vault-interface)
  - [Implementations](#implementations)
  - [Wiring vaultSecrets](#wiring-vaultsecrets)
  - [Resolution flow](#resolution-flow)
  - [Secret files: resolveKeyStore](#secret-files-resolvekeystore)
- [How providers resolve their API key](#how-providers-resolve-their-api-key)
- [credentials.jrl](#credentialsjrl)
- [Local development](#local-development)
- [Adding a new provider](#adding-a-new-provider)
- [Reference: file map](#reference-file-map)

---

# Credentials

A credential captures everything needed to authenticate to one external service. Credentials are
persisted as rows in `credentialDAO`.

## The base model

`foam.core.auth.Credential` is the root of all credentials.

It implements **`KeyStoreAware`**, which gives every credential:

- **`vault`** — the name of a `CSpec` service implementing `KeyStoreManager`.
- **`resolveSecret(x, secretId)`** — if `vault` is set, delegates to `vault.getSecret(x, secretId)`;
  if `vault` is empty, **returns `secretId` unchanged** (the value is used as it is).
- **`resolveKeyStore(x, alias, storeType, passphrase)`** — for a secret that is a whole keystore
  file; see [Secret files: resolveKeyStore](#secret-files-resolvekeystore).

`KeyStoreAware` is not specific to credentials: any class with a secret to read can implement it.
`foam.core.notification.email.EmailServiceConfig` does, so the SMTP, IMAP and Microsoft Graph agents
read their password or client secret with `getPasswordSecret(x)`.
Credentials are where secrets are most often kept, so the base class implements it for all of them.

A credential type decides which of its properties are *potential* secrets, by giving each one a
`...Secret` method that passes the property's value to `resolveSecret`. For example,
`getPasswordSecret(x)` returns `resolveSecret(x, getPassword())`, and `getApiKeySecret(x)` returns
`resolveSecret(x, getApiKey())`. The record decides whether they are
treated as secrets: with `vault` set, those properties hold aliases in that vault; without it, they
hold the values themselves. Other properties, such as `username` or `url`, are always plain values.
The same code reads both kinds of record, so moving a credential into a vault is per-credential and
non-breaking.

Base properties:

| Property | Notes |
|---|---|
| `id` | String; the credential's lookup key in `credentialDAO` |
| `type` | Derived, read-only — the credential's class name |
| `enabled` | Boolean, defaults `true` |
| `serviceName` | A label for the service this credential is for, e.g. `ClaudeLLMService` or `Hugging Face` |
| `username` / `password` | For username/password schemes; read the password through `getPasswordSecret(x)` |
| `vault` | CSpec name of the vault; empty means resolve as literal |

## APIKeyCredential

`foam.core.auth.APIKeyCredential` extends `Credential` and covers every auth scheme that reduces to
a single opaque string:

```javascript
foam.CLASS({
  package: 'foam.core.auth',
  name: 'APIKeyCredential',
  extends: 'foam.core.auth.Credential',

  properties: [
    { class: 'String', name: 'apiKey', includeInDigest: true }
  ],

  methods: [{
    name: 'getApiKeySecret',
    type: 'String',
    args: 'Context x',
    javaCode: 'return resolveSecret(x, getApiKey());'
  }]
});
```

The `apiKey` field holds either a vault alias (vault set) or the value itself (no vault).
Callers always use `getApiKeySecret(x)` — never `getApiKey()` directly — so the vault passthrough
fires transparently.

## The credential family

Subclasses of `Credential` specialize by auth scheme:

| Credential | Auth scheme | Distinctive fields |
|---|---|---|
| `Credential` (base) | Username / password | `username` / `password` → `getPasswordSecret(x)` |
| **`APIKeyCredential`** | Single API key | `apiKey` → `getApiKeySecret(x)` |

`APIKeyCredential` is the right base for any provider that presents one opaque string (LLM
providers, embedding providers, webhook shared secrets, etc.).

---

# Vaults

A vault is a service that returns secret material by alias. The abstraction has two halves: the
**consumer side** (`KeyStoreAware`, on every credential) and the **provider side** (the
`KeyStoreManager` interface and the classes that implement it).

## How a credential uses a vault

Set `vault` to the CSpec name of the vault, and put the secret's **alias** in the field:

```javascript
c({ "class": "foam.core.auth.APIKeyCredential",
    "id":          "foam/llm/claude",
    "serviceName": "ClaudeLLMService",
    "vault":       "vaultSecrets",         // which vault CSpec to use
    "apiKey":      "foam/llm/claude/api-key" })  // alias, not the literal key
```

At runtime `getApiKeySecret(x)` calls `resolveSecret(x, "foam/llm/claude/api-key")`, which routes
to `vaultSecrets.getSecret(x, "foam/llm/claude/api-key")` and returns the real key.

**Without a vault**, for a value that isn't a secret, such as the placeholder key a local model
server accepts:

```javascript
p({ "class": "foam.core.auth.APIKeyCredential",
    "id":     "example/local-llm",
    "apiKey": "ollama" })   // the value itself — vault property absent
```

`resolveSecret` returns the value unchanged, so `getApiKeySecret(x)` returns `ollama`. A real API
key or token always goes in a vault, never in the record.

## The vault interface

`foam.core.security.KeyStoreManager` is the provider contract. The one method credentials care about:

- **`getSecret(x, alias) → String`** — returns the secret string for the given alias.

## Implementations

| Implementation | What it is | Use |
|---|---|---|
| **`FileKeyStoreManager`** | Reads `KEY=VALUE` lines from a plain file; hot-reloads on every `getSecret` call | Local development |
| `AWSSecretsManager` (example) | Fetches a secret string from AWS Secrets Manager (not part of foam3; an application provides its own) | Production |
| `StorageKeyStoreManager` | Reads a keystore file (JKS, PKCS12) from disk | The development HTTPS certificate (`https` deployment); not recommended for secrets |
| `CachingKeyStoreManager` | Decorator over another implementation; memoizes results; `reload()` clears cache | Optional wrapper |
| `EmptyKeyStoreManager` | Returns `""` — no-op | Testing |

### FileKeyStoreManager

`FileKeyStoreManager` is foam3's **development vault**. It keeps secrets in a plain text file, one
alias and its secret per line, so getting started needs nothing more than a text editor. It is
registered as `vaultSecrets` by the `vault` deployment (see [Wiring vaultSecrets](#wiring-vaultsecrets)).

**Where the file lives.** `secretsPath` defaults to `../var/dev-secrets.env`. A relative path
starting with `..` is resolved from the application's runtime `journals/` folder, so the file is
`/opt/<app>/var/dev-secrets.env`: next to the running application, outside the code tree, where it
can't be committed by accident and survives a build that resets the journals (`-j`). An absolute
path can be set instead.

**Format.** One `alias=secret` per line:

```sh
# Lines starting with # are comments; blank lines are ignored.
# Each line is split at the FIRST '=', so a secret may itself contain '='.
# Alias and secret are trimmed.
foam/llm/claude/api-key=sk-ant-api03-REAL_KEY_HERE
foam/llm/openai/api-key=sk-REAL_KEY_HERE
foam/llm/deepseek/api-key=sk-REAL_KEY_HERE
```

A secret must fit on one line. For a file secret, such as a keystore, store its base64 encoding
without line breaks (see [Secret files: resolveKeyStore](#secret-files-resolvekeystore)).

**Behaviour:**

- **Edits apply on the next call.** `getSecret` re-reads the file every time, so a secret added or
  changed in the file is used without a rebuild or restart.
- **A missing file doesn't stop the server.** The manager logs `Secrets file not found` and starts
  with no secrets. The first lookup then fails with `Secret not found: <alias>`, as does a lookup
  for any alias the file doesn't have.
- **Only `getSecret`.** It looks up text values by alias, which is all credentials need.
  `KeyStoreManager` also defines key-management methods, `loadKey` and `storeKey`, but they are
  deprecated, and `FileKeyStoreManager` doesn't support them. Store key files in the vault as
  base64 instead (see
  [Secret files: resolveKeyStore](#secret-files-resolvekeystore)).

**Development only.** The secrets sit unencrypted on disk, readable by anyone with access to the
file, so keep it readable only by you (`chmod 600`). This also makes it easy for a team to share a
development or sandbox setup by exchanging the file. It is not suitable for production: protecting
the file would need another secret, and that one would need protecting too. In production, register
a vault that runs on the platform's own secrets manager under the same name.

## Wiring vaultSecrets

The vault is registered as a `CSpec` whose `name` matches the credentials' `vault` property. This
foam3 uses the environment-agnostic name **`vaultSecrets`** so that the same
`credentials.jrl` works with any vault implementation — only the `services.jrl` entry changes per deployment.

**Local development** (`foam3/deployment/vault/services.jrl`):

```javascript
p({
  "class": "foam.core.boot.CSpec",
  "name":  "vaultSecrets",
  "lazy":  false,
  "serviceScript": """
    return new foam.core.security.FileKeyStoreManager.Builder(x)
      .setSecretsPath("../var/dev-secrets.env")
      .build();
  """
})
```

**Production** — replace the body with the application's own vault, for example a hypothetical
`AWSSecretsManager`, optionally wrapped in `CachingKeyStoreManager`:

```javascript
p({
  "class": "foam.core.boot.CSpec",
  "name":  "vaultSecrets",
  "lazy":  false,
  "serviceScript": """
    return new foam.core.security.CachingKeyStoreManager(
      new com.example.security.AWSSecretsManager.Builder(x)
        .setRegionId("us-east-1")
        .build());
  """
})
```

No other file changes. `credentials.jrl` references `"vault":"vaultSecrets"` in both environments.

## Resolution flow

```
  Credential (vault="vaultSecrets", apiKey holds an alias)
        │  getApiKeySecret(x)
        │    resolveSecret(x, "foam/llm/claude/api-key")
        ▼
  vault set?  ──no──▶  return alias unchanged  (literal API key)
        │ yes
        ▼
  x.get("vaultSecrets") : KeyStoreManager
        │  getSecret(x, "foam/llm/claude/api-key")
        ▼
  FileKeyStoreManager          ──▶  reads dev-secrets.env  (local dev)
  AWSSecretsManager            ──▶  AWS API call            (production)
        │
        ▼
  real API key string  ◀── returned to the provider's apiKey getter
```

## Secret files: resolveKeyStore

Most secrets are short strings: passwords, API keys, tokens. Some are whole files, such as a
PKCS12 (`.p12`) keystore holding a private key and certificates for signing or mutual TLS. A vault
returns strings, so such a file is stored in the vault **base64-encoded**, under an alias like any
other secret.

**Best practice: keep every secret in the vault, files included.** Don't leave a certificate or key
file on disk next to the application. A file on disk is a second place where secrets live:

- **It isn't centralized.** The secrets manager doesn't know about it, so the file gets none of the
  manager's access control, audit log or rotation.
- **It is harder to rotate.** A new file has to be copied to every server or container and picked
  up there. A secret in the vault is updated in one place and used on the next call.
- **It needs its own protection:** file permissions, backups, keeping it out of images.

Storing the file as a base64 string works with any secrets manager, since they all store strings.

To encode a file, put its base64 on one line:

```bash
base64 -i vault.p12      # macOS
base64 -w0 vault.p12     # Linux
```

Store the output in the vault under an alias, for example `myapp/ssl/keystore`.

`KeyStoreAware.resolveKeyStore(x, alias, storeType, passphrase)` turns it back into a usable
keystore, in memory, with no file on disk:

1. `resolveSecret(x, alias)` returns the base64 string from the vault.
2. The string is base64-decoded. Line-wrapped base64 is accepted.
3. The bytes are loaded as a `java.security.KeyStore` of `storeType` (e.g. `PKCS12`), unlocked
   with `passphrase`.

The passphrase is passed in already resolved. It is usually a secret too, read with
`resolveSecret` under its own alias:

```java
KeyStore ks = resolveKeyStore(x, getKeyStorePath(), "PKCS12", resolveSecret(x, getKeyStorePass()));
```

In foam3, `SslContextFactory` works this way: with `vault` set, its `keyStorePath` and
`trustStorePath` are aliases of base64 keystores in the vault. Without a vault they are still read
as files from storage, for backward compatibility; prefer the vault.

Points to keep in mind:

- **It needs a vault.** Without one, `resolveSecret` returns the alias itself, which isn't base64,
  and loading fails.
- **One line in `FileKeyStoreManager`.** The secrets file holds one `alias=value` per line, so
  the base64 must have no line breaks, as the commands above produce. The trailing `=` padding is
  fine, since each line is split at the first `=`.
- **Nothing is cached** by `resolveKeyStore` itself; each call decodes and loads again. Wrap the
  vault in `CachingKeyStoreManager` to avoid fetching the string each time.
- **About the name.** "Keystore" is overloaded here. `KeyStoreManager` is the vault interface, and
  `StorageKeyStoreManager` reads a keystore file directly from disk. Avoid using it: a key file on disk is exactly what this section advises
  against, and its key-management methods are deprecated. In `resolveKeyStore`, "keystore" means the file of keys and certificates being
  loaded from the vault, not the vault itself.

---

# How providers resolve their API key

LLM providers do **not** implement `KeyStoreAware` — they don't need to. The credential object
handles vault resolution. Providers use two properties, with a `javaGetter` on `apiKey`:

```javascript
properties: [
  {
    class: 'String',
    name:  'credentialId',
    value: 'foam/llm/claude'       // which row to find in credentialDAO
  },
  {
    class: 'String',
    name:  'apiKey',
    javaGetter: `
      if ( apiKeyIsSet_ ) return apiKey_;
      foam.core.auth.APIKeyCredential cred = (foam.core.auth.APIKeyCredential)
        ((foam.dao.DAO) getX().get("credentialDAO")).find(getCredentialId());
      if ( cred == null )
        throw new RuntimeException("LLM credential not found: " + getCredentialId());
      return cred.getApiKeySecret(getX());
    `
  }
]
```

- `credentialId` names the credential row (matches the `id` field in `credentials.jrl`).
- The `javaGetter` on `apiKey` runs on **every** `getApiKey()` call, unless a key was set on the
  instance. It looks up the credential and delegates to `getApiKeySecret(x)`, which triggers vault
  resolution, so a key rotated in the vault is used on the next call.
- `ClaudeLLMService` and `OpenAILLMService` define this pattern. `DeepSeekLLMService` and
  `OllamaLLMService` extend `OpenAILLMService` and inherit the getter: DeepSeek overrides
  `credentialId`; Ollama runs locally without a key and only overrides `baseURL` / `defaultModel`.
- A `url` on the `foam/llm/openai` credential, host only (e.g. `http://host:8001`), points
  `OpenAILLMService` at an OpenAI-compatible endpoint, `<url>/v1/chat/completions`, and
  `OpenAIEmbeddingServiceImpl` at `<url>/v1/embeddings`. It is read on every call, so an edit
  applies without a restart. A `baseURL` set on the instance, or one a subclass declares (Ollama,
  DeepSeek), still wins.

---

# credentials.jrl

`foam3/src/foam/core/ai/credentials.jrl` declares the credentials for all AI providers. The `vault` name
must match the CSpec registered in `services.jrl`; the `apiKey` value is the alias the vault will
resolve:

```javascript
// foam3/src/foam/core/ai/credentials.jrl

// LLM providers
c({ "class":"foam.core.auth.APIKeyCredential", "id":"foam/llm/claude",
    "serviceName":"ClaudeLLMService",   "vault":"vaultSecrets", "apiKey":"foam/llm/claude/api-key"   })
c({ "class":"foam.core.auth.APIKeyCredential", "id":"foam/llm/openai",
    "serviceName":"OpenAILLMService",   "vault":"vaultSecrets", "apiKey":"foam/llm/openai/api-key"   })
c({ "class":"foam.core.auth.APIKeyCredential", "id":"foam/llm/deepseek",
    "serviceName":"DeepSeekLLMService", "vault":"vaultSecrets", "apiKey":"foam/llm/deepseek/api-key" })
// OllamaLLMService: local, no credential needed

// Vector / embedding providers
// Ollama embedding runs locally — no credential needed.
// Add entries here when a cloud embedding provider (e.g. OpenAI) is introduced.
```

### Alias naming convention

Aliases use a hierarchical path: `<namespace>/<subsystem>/<provider>/<field>`.

| Provider | Alias |
|---|---|
| Claude | `foam/llm/claude/api-key` |
| OpenAI | `foam/llm/openai/api-key` |
| DeepSeek | `foam/llm/deepseek/api-key` |
| (future) OpenAI embedding | `foam/embedding/openai/api-key` |

The `foam/` prefix identifies secrets that live in the `foam3` layer (not application-specific).

---

# Local development

**1. Copy the template and fill in real keys:**

```bash
cp foam3/deployment/vault/dev-secrets.env.template ../var/dev-secrets.env
# Edit ../var/dev-secrets.env — replace each REPLACE_ME with a real key.
```

> **macOS Finder note:** Finder hides the `.template` extension, so the copied file may appear
> as `dev-secrets.env` in Finder even though it is still named `dev-secrets.env.template` on
> disk. Always use the terminal `cp` command above (which produces the correctly named file) rather
> than duplicating via Finder. You can verify the real name with `ls /opt/<app>/var/`.

The file lives in the application folder under `/opt` (outside the code tree) and is never committed.

**2. Format:**

```sh
# AI provider API keys — fill in real values.
# dev-secrets.env lives outside the code tree; never commit it.

# LLM providers
foam/llm/claude/api-key=sk-ant-api03-REAL_KEY_HERE
foam/llm/openai/api-key=sk-REAL_KEY_HERE
foam/llm/deepseek/api-key=sk-REAL_KEY_HERE
# Ollama: local, no key needed
```

**3. Ensure the `vaultSecrets` CSpec is loaded** by including the `vault` deployment in your build
journals, e.g. `-Jvault`. The `FileKeyStoreManager` points at `../var/dev-secrets.env` in the
application run-time folder under `/opt`.

**4. Hot reload:** edits to `dev-secrets.env` are picked up without a server restart — the manager
re-reads the file on each `getSecret` call.

---

# Adding a new provider

Adding an LLM or embedding provider that requires an API key takes four steps.

**1. Choose an alias.** Follow the naming convention: `foam/<subsystem>/<provider>/api-key`.
For example, a Cohere embedding provider: `foam/embedding/cohere/api-key`.

**2. Add a credential entry** to `foam3/src/foam/core/ai/credentials.jrl`:

```javascript
c({ "class":"foam.core.auth.APIKeyCredential", "id":"foam/embedding/cohere",
    "serviceName":"CohereEmbeddingService", "vault":"vaultSecrets",
    "apiKey":"foam/embedding/cohere/api-key" })
```

**3. Wire the provider class.** In the provider's `.js` file, add `credentialId` and `apiKey`
properties with the same `javaGetter` pattern (see [How providers resolve their API key](#how-providers-resolve-their-api-key)).
If the provider extends an existing one that already has the getter, only override `credentialId`.

**4. Add the alias to `../var/dev-secrets.env`** (and add a placeholder to the template):

```sh
foam/embedding/cohere/api-key=REAL_KEY_HERE
```

That's all. The vault resolves the new alias in all environments — only the vault CSpec
(`FileKeyStoreManager` vs. `AWSSecretsManager`) differs.

---

# Reference: file map

| Concern | File |
|---|---|
| Credential base class | `foam3/src/foam/core/auth/Credential.js` |
| API-key credential | `foam3/src/foam/core/auth/APIKeyCredential.js` |
| Secret-resolution interface (`resolveSecret`, `resolveKeyStore`) | `foam3/src/foam/core/security/KeyStoreAware.js` |
| KeyStore manager interface (`getSecret`) | `foam3/src/foam/core/security/KeyStoreManager.js` |
| Local dev vault (file-backed) | `foam3/src/foam/core/security/FileKeyStoreManager.js` |
| Caching decorator | `foam3/src/foam/core/security/CachingKeyStoreManager.js` |
| Keystore file on disk (development HTTPS certificate) | `foam3/src/foam/core/security/StorageKeyStoreManager.js` |
| SSL context (vaulted keystores via `resolveKeyStore`) | `foam3/src/foam/box/socket/SslContextFactory.js` |
| LLM provider classes | `foam3/src/foam/core/ai/llm/provider/` |
| Credential journal (all environments) | `foam3/src/foam/core/ai/credentials.jrl` |
| Local dev vault CSpec | `foam3/deployment/vault/services.jrl` |
| Secrets file template | `foam3/deployment/vault/dev-secrets.env.template` |
| LLM service CSpec (provider selection) | `foam3/src/foam/core/ai/services.jrl` |
