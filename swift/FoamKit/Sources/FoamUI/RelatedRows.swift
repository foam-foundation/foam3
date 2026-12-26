/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// The rows of one relationship on the page of a record: the first few, and the
/// way to all of them (foam3's EmbeddedTableView).
struct RelatedRows<Of: FObject>: View {
  let relationship: Relationship<Of>
  let row: Of
  let x: Context
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    if let model = x.models[relationship.daoKey] { section(model) }
  }

  private func section<Target: FObject>(_: Target.Type) -> AnyView {
    AnyView(
      RelatedSection<Target>(
        related: Related(relationship, of: row, x: x, menus: names.menus)
      )
    )
  }
}

/// The first rows of a relationship, and what a person may do with them.
@Observable
final class Related<Of: FObject> {
  let title: String
  let daoKey: String
  let x: Context
  let relationship: any RelationshipOfRecord
  let list: DAOList<Of>
  /// nil until the server has answered. A page keeps the permissions that it
  /// was opened with, so no row is shown before.
  private(set) var allows: Set<Permission>?
  private(set) var canCreate = false
  /// The row that the person made here last. It is shown also when it comes
  /// after the first few.
  private var made: DAORow<Of>?
  private static var shown: Int { 5 }
  private let menus: SharedMenus

  init<Source: FObject>(
    _ relationship: Relationship<Source>,
    of row: Source,
    x: Context,
    menus: SharedMenus? = nil
  ) {
    self.menus = menus ?? SharedMenus(x: x)
    title = relationship.label
    daoKey = relationship.daoKey
    self.x = x
    let ofRecord = relationship.of(row)
    self.relationship = ofRecord
    // one more than is shown, to know whether there are more
    list = DAOList(
      x.dao(relationship.daoKey),
      among: { try await ofRecord.predicate(x) },
      pageSize: Self.shown + 1
    )
  }

  var isLoaded: Bool { list.isLoaded && allows != nil }
  var rows: [DAORow<Of>] {
    guard isLoaded else { return [] }
    let first = list.rows.prefix(Self.shown)
    return first
      + [made].compactMap(\.self).filter { made in
        !first.contains { $0.id == made.id }
      }
  }
  var hasMore: Bool { isLoaded && list.rows.count > Self.shown }
  var problem: (any Error)? { list.problem }

  /// - made: the key of a row that the person just made here.
  func load(made key: String? = nil) async {
    async let answer = menus.allows(daoKey)
    if let key = key ?? made?.id,
      let found = try? await list.filteredDAO().where(
        EQ(Of.untypedID, .string(key))
      ).select()
    {
      made = found.first.map(DAORow.init)
    }
    await list.load()
    // no Import: the rows of a file would not be linked to the record
    if let answer = await answer {
      allows = answer.subtracting([.import]).possible(in: list.dao)
    }
    // no answer, and nobody left the page: the rows can be read
    else if allows == nil, !Task.isCancelled {
      allows = []
    }
    let canCreate = await x.canCreate(
      Of.self,
      daoKey: daoKey,
      within: allows ?? [],
      in: relationship
    )
    if !Task.isCancelled { self.canCreate = canCreate }
  }
}

private struct RelatedSection<Of: FObject>: View {
  @State var related: Related<Of>
  @State private var isCreating = false
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    Section {
      ForEach(related.rows) { row in
        NavigationLink {
          DetailView(
            record: Record(
              row.object,
              in: related.daoKey,
              x: related.x,
              mode: .VIEW,
              allows: related.allows ?? []
            ),
            daoKey: related.daoKey
          ) { Task { await related.load() } }
          .environment(names)
        } label: {
          RowSummary(object: row.object, daoKey: related.daoKey)
        }
      }
      if related.hasMore {
        NavigationLink {
          DAOView<Of>(
            daoKey: related.daoKey,
            title: related.title,
            allows: related.allows ?? [],
            x: related.x,
            relationship: related.relationship
          ).environment(names)
        } label: {
          Text("Show all", bundle: #bundle)
        }
      }
      if related.rows.isEmpty { state }
    } header: {
      // the header is there with and without rows, so it does the reading, also
      // when a person comes back to the page
      HStack {
        Text(verbatim: related.title)
        Spacer()
        if related.canCreate {
          Button {
            isCreating = true
          } label: {
            // large enough for a finger, and the header stays as low as the
            // others
            Label {
              Text("New \(Of.classInfo.label)", bundle: #bundle)
            } icon: {
              Image(systemName: "plus")
            }.padding(14).contentShape(.rect)
          }
          .labelStyle(.iconOnly)
          .padding(-14)
        }
      }
      .task {
        await related.load()
        await related.list.follow()
      }
      .sheet(isPresented: $isCreating) {
        CreateView(
          record: Record<Of>(
            newIn: related.daoKey,
            x: related.x,
            relationship: related.relationship
          ),
          daoKey: related.daoKey
        ) { new in Task { await related.load(made: new.key) } }
        .foamSheet()
      }
    }
  }

  @ViewBuilder private var state: some View {
    if !related.isLoaded {
      ProgressView().frame(maxWidth: .infinity)
    } else if let problem = related.problem {
      Text(verbatim: message(for: problem)).foregroundStyle(.secondary)
      TryAgainButton { Task { await related.load() } }
    } else {
      Text("Nothing here yet", bundle: #bundle).foregroundStyle(.secondary)
    }
  }
}
