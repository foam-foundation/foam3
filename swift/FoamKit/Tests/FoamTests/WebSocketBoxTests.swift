/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

/// The texts are those of a real run against a foam3 server.
struct WebSocketBoxTests {
  private func event(_ text: String) throws -> DAOEvent? {
    try WebSocketBox.event(in: JSON(parsing: Data(text.utf8)))
  }

  @Test func theCallIsTheOneThatTheServerTakes() throws {
    let box = WebSocketBox(
      MemoryBox(),
      server: try #require(URL(string: "http://localhost:8210")),
      sessionId: "<session>"
    )
    let written =
      #"{"class":"foam.box.Envelope","message":{"class":"foam.box.SessionedMessage","sessionId":"<session>","message":{"class":"foam.box.RPCMessage","name":"listen_","args":[null,{"class":"foam.dao.ClientSink","delegate":{"class":"foam.box.SubBox","name":"events","delegate":{"class":"foam.box.ReturnBox"}}},null]}},"replyBox":{"class":"foam.box.SubBox","name":"listening","delegate":{"class":"foam.box.ReturnBox"}}}"#
    #expect(box.listenCall == (try JSON(parsing: Data(written.utf8))))
    let ping =
      #"{"class":"foam.box.Envelope","message":{"class":"foam.box.KeepAlivePing"},"replyBox":{"class":"foam.box.SubBox","name":"pong","delegate":{"class":"foam.box.ReturnBox"}}}"#
    #expect(WebSocketBox.ping == (try JSON(parsing: Data(ping.utf8))))
  }

  @Test func theMessagesOfTheServerAreEvents() throws {
    #expect(
      try event(
        #"{"class":"foam.box.Envelope","message":{"class":"foam.box.SubBoxMessage","name":"listening","message":{"class":"foam.box.RPCReturnMessage","executionTime":0}}}"#
      ) == .reset
    )
    #expect(
      try event(
        #"{"class":"foam.box.Envelope","message":{"class":"foam.box.SubBoxMessage","name":"events","message":{"class":"foam.box.RPCMessage","name":"put","args":[{"class":"a.J","s":"f9","t":"9e"},null]}}}"#
      ) == .put(["class": "a.J", "s": "f9", "t": "9e"])
    )
    #expect(
      try event(
        #"{"class":"foam.box.Envelope","message":{"class":"foam.box.SubBoxMessage","name":"events","message":{"class":"foam.box.RPCMessage","name":"remove","args":[{"class":"a.B","id":"81"},null]}}}"#
      ) == .remove(["class": "a.B", "id": "81"])
    )
    #expect(
      try event(
        #"{"class":"foam.box.Envelope","message":{"class":"foam.box.SubBoxMessage","name":"pong","message":{"class":"foam.box.KeepAlivePong"}}}"#
      ) == nil
    )
  }

  @Test func aRefusalEndsTheListening() {
    #expect(
      throws: RemoteException(
        id: "foam.core.auth.AuthorizationException",
        message: "This store sends no live updates."
      )
    ) {
      try event(
        #"{"class":"foam.box.Envelope","message":{"class":"foam.box.SubBoxMessage","name":"listening","message":{"class":"foam.box.RPCErrorMessage","data":{"class":"foam.box.RemoteException","id":"foam.core.auth.AuthorizationException","message":"This store sends no live updates."}}}}"#
      )
    }
  }

  @Test func aMemoryBoxReportsItsChanges() async throws {
    let memory = MemoryBox(),
      dao: any DAO<Note> = ClientDAO(daoKey: "noteDAO", box: memory)
    var events = dao.listen().makeAsyncIterator()
    #expect(try await events.next() == .reset)
    let note = Note {
      $0.id = "1"; $0.text = "Why?"
    }
    try await dao.put(note)
    #expect(try await events.next() == .put(note.json))
    try await dao.remove(note)
    #expect(try await events.next() == .remove(note.json))
    await memory.hangUp(ConnectionLost())
    await #expect(throws: ConnectionLost.self) { try await events.next() }
  }
}
