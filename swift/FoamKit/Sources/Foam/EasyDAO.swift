/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// The settings of a DAO of the server, and the DAOs that they stand for
/// (foam3's foam.dao.EasyDAO, with its names):
///
///     let x = Context(box: server, models: Context.served)
///       .with(
///         EasyDAO(of: Barn.self, daoKey: "barnDAO", saf: true)
///       )
///
/// From the outside in: `readOnly`, `cache`, `saf`, the DAO that the context
/// had.
public struct EasyDAO<Of: FObject>: Sendable {
  let daoKey: String
  let cache: Bool
  let saf: Bool
  let readOnly: Bool

  /// - cache: the phone has a copy of all rows, in a file of `x.storage`. Reads
  ///   and queries are answered from it, also with no connection.
  /// - saf: store and forward. A change that cannot be sent waits on the phone,
  ///   and is sent later. It comes with `cache`, because the copy says what a
  ///   person changed. A box has to know who is signed in: see
  ///   `SessionClientBox`.
  /// - readOnly: a write is an error, and nothing is sent.
  public init(
    of _: Of.Type,
    daoKey: String,
    cache: Bool = false,
    saf: Bool = false,
    readOnly: Bool = false
  ) {
    (self.daoKey, self.cache) = (daoKey, cache || saf)
    (self.saf, self.readOnly) = (saf, readOnly)
  }

  func dao(_ x: Context) -> any DAO<Of> {
    var dao: any DAO<Of> = x.dao(daoKey)
    if saf { dao = StoreAndForwardDAO(delegate: dao, daoKey: daoKey, x: x) }
    if cache {
      dao = CachingDAO(
        src: dao,
        cache: JDAO(filename: daoKey, storage: x.storage),
        confirm: { [sender = x.sender] in
          try await sender?.confirm(again: true)
        }
      )
    }
    if readOnly { dao = ReadOnlyDAO(delegate: dao) }
    return dao
  }
}

extension Context {
  /// This context with the DAOs that the settings stand for.
  public func with(_ easy: EasyDAO<some FObject>) -> Context {
    let dao = easy.dao(self)
    return with(easy.daoKey, dao)
  }
}
