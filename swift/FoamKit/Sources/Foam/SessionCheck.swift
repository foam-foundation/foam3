/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Asks the server whose session it is. A session that the server forgot gets
/// answers too: those of its anonymous user, who sees other rows. So a copy on
/// the phone asks before it takes the rows that it read.
struct SessionCheck: Sendable {
  let box: any Box
  /// Who is signed in, as the app says it.
  let userId: Int
  let storage: FileSystemStorage

  /// Throws when the session is not that of this person any more.
  func confirm() async throws {
    // this person signed out, or another one signed in
    try storage.check()
    let subject = try await box.live.send(
      RPCMessage(
        service: "auth",
        name: "getCurrentSubject",
        args: [],
        isRead: true
      )
    )
    guard Int(json: subject["user"]["id"]) == userId else {
      throw RemoteException(
        id: "foam.core.auth.AuthenticationException",
        message: ""
      )
    }
  }
}
