/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// What a person may do with rows. The raw values are the actions in foam3's
/// permission names, such as `barn.create`.
public nonisolated enum Permission: String, CaseIterable, Sendable {
  case create, update, remove
  /// Only a menu can remove these two: the server has no permission for them.
  case export, `import`

  /// Its property in foam3's DAOControllerConfig.
  var predicate: String {
    switch self {
    case .create: "createPredicate"
    case .update: "editPredicate"
    case .remove: "deletePredicate"
    case .export: "exportPredicate"
    case .import: "importPredicate"
    }
  }
}

/// The list of a DAO, a record of it, and the form for a new one, made from the
/// model alone (foam3's DAOController). The app puts it in a NavigationStack.
public struct DAOController: View {
  let x: Context
  let config: DAOControllerConfig
  let allows: Set<Permission>
  let predicate: Foam.Predicate?
  @State private var names: ReferenceNames

  /// - allows: what this list offers. The server is also asked whether the
  ///   person has the permission.
  /// - predicate: which rows of the DAO the list is about, as a menu's
  ///   `predicate` in foam3.
  public init(
    x: Context,
    daoKey: String,
    title: String,
    allows: Set<Permission> = Set(Permission.allCases),
    predicate: Foam.Predicate? = nil
  ) {
    self.init(
      x: x,
      config: DAOControllerConfig {
        ($0.daoKey, $0.browseTitle) = (daoKey, title)
      },
      allows: allows,
      predicate: predicate
    )
  }

  /// The list of a menu, with the settings of the menu.
  init(x: Context, config: DAOControllerConfig) {
    self.init(
      x: x,
      config: config,
      allows: config.allows,
      predicate: config.rows
    )
  }

  private init(
    x: Context,
    config: DAOControllerConfig,
    allows: Set<Permission>,
    predicate: Foam.Predicate?
  ) {
    self.x = x
    self.config = config
    self.allows = allows
    self.predicate = predicate
    _names = State(initialValue: ReferenceNames(x: x))
  }

  public var body: some View {
    if let model = x.models[config.daoKey] {
      Self.view(model, self).environment(names)
    }
  }

  private static func view<Of: FObject>(_: Of.Type, _ from: DAOController)
    -> AnyView
  {
    AnyView(
      DAOView<Of>(
        daoKey: from.config.daoKey,
        title: from.config.title(of: Of.self),
        allows: from.allows,
        x: from.x,
        predicate: from.predicate,
        config: from.config
      )
    )
  }
}

struct DAOView<Of: FObject>: View {
  let daoKey: String
  let title: String
  let allows: Set<Permission>
  let x: Context
  @State private(set) var list: DAOList<Of>
  @State private var opened: DAORow<Of>?
  @State private var sheet: ListSheet?
  @State private var canCreate = false
  private let relationship: (any RelationshipOfRecord)?
  private let config: DAOControllerConfig
  @AppStorage private var chosenColumns: String
  @Environment(\.horizontalSizeClass) private var width
  @Environment(\.dynamicTypeSize) private var textSize
  @Environment(\.foamLook) private var look
  @Environment(ReferenceNames.self) private var names

  /// - predicate: which rows of the DAO, for the list of a menu.
  /// - relationship: which rows of the DAO, for the list of a relationship.
  /// - config: the columns and the order of a menu.
  init(
    daoKey: String,
    title: String,
    allows: Set<Permission>,
    x: Context,
    predicate: Foam.Predicate? = nil,
    relationship: (any RelationshipOfRecord)? = nil,
    config: DAOControllerConfig = DAOControllerConfig()
  ) {
    let all: any DAO<Of> = x.dao(daoKey)
    self.daoKey = daoKey
    self.title = title
    self.allows = allows.possible(in: all)
    self.x = x
    self.relationship = relationship
    self.config = config
    _list = State(
      initialValue: DAOList(
        predicate.map { all.where($0) } ?? all,
        among: relationship.map { relationship -> DAOList<Of>.Among in
          { try await relationship.predicate(x) }
        },
        columns: config.columns(of: Of.self),
        searched: config.searched(of: Of.self),
        order: config.order(of: Of.self)
      )
    )
    _chosenColumns = AppStorage(wrappedValue: "", ChosenColumns.key(daoKey))
  }

  /// Those that the person chose; nil while they chose none.
  private var chosen: [any PropertyInfo]? {
    ChosenColumns.columns(chosenColumns, of: Of.self, x)
  }

  var body: some View {
    Group { if isTable { table } else { rows } }
      .foamList()
      .overlay { ListState(list: list) }
      .navigationTitle(Text(verbatim: title))
      .searches(list)
      .unsentBar()
      .keepsInStep(names.unsent)
      .refreshable {
        await names.unsent.send()
        await list.refresh()
        await names.readAgain()
      }
      .loads(list)
      .task { await list.follow() }
      .task {
        canCreate = await x.canCreate(
          Of.self,
          daoKey: daoKey,
          within: allows,
          in: relationship
        )
      }
      .toolbar {
        ListTools(
          list: list,
          name: Of.classInfo.label,
          canCreate: canCreate,
          allows: allows,
          sheet: $sheet
        )
      }
      .navigationDestination(item: $opened) { row in
        DetailView(
          record: Record(
            row.object,
            in: daoKey,
            x: x,
            mode: .VIEW,
            allows: allows
          ),
          daoKey: daoKey
        ) { Task { await list.load() } }
        // a pushed page takes its environment from the stack, not from this
        // list
        .environment(names)
      }
      .sheet(item: $sheet) { page(of: $0).foamSheet() }
  }

  @ViewBuilder private func page(of sheet: ListSheet) -> some View {
    let onChange = { _ = Task { await list.load() } }
    switch sheet {
    case .create:
      CreateView(
        record: Record<Of>(newIn: daoKey, x: x, relationship: relationship),
        daoKey: daoKey,
        title: config.createTitle
      ) { _ in onChange() }
    case .filter: FilterSheet(list: list)
    case .columns: ColumnsSheet(saved: $chosenColumns, list: list, x: x)
    case .export:
      ExportSheet(list: list, columns: chosen ?? list.columns, title: title)
    case .import(let file):
      ImportSheet(
        rows: RowImport<Of>(file, into: daoKey, allows: allows, names: names),
        onChange: onChange
      )
    }
  }

  /// Columns need width, and very large text leaves none.
  private var isTable: Bool {
    width == .regular && !textSize.isAccessibilitySize
  }

  /// The chosen row is the open one, so coming back leaves none chosen.
  private var openedID: Binding<String?> {
    Binding {
      opened?.id
    } set: { id in
      opened = list.rows.first { $0.id == id }
    }
  }

  private var table: some View {
    Table(
      of: DAORow<Of>.self,
      selection: openedID,
      sortOrder: $list.query.order
    ) {
      TableColumnForEach(chosen ?? list.columns, id: \.name) { column in
        TableColumn(
          Text(verbatim: column.label),
          sortUsing: ColumnOrder(column: column.name)
        ) { row in
          VStack(alignment: .leading, spacing: 2) {
            PropertyText(property: column, object: row.object).lineLimit(2)
            if column.name == (chosen ?? list.columns).first?.name {
              UnsentMark(daoKey: daoKey, key: row.id)
            }
          }
          // a table has no last cell of its own to wait for, as MoreRows is in
          // a list
          .onAppear {
            if row.id == list.rows.last?.id { Task { await list.loadMore() } }
          }
        }
      }
    } rows: {
      ForEach(list.rows) { TableRow($0) }
    }
    .safeAreaInset(edge: .bottom) {
      if list.isReadingMore {
        ProgressView()
      } else if let problem = list.nextPageProblem {
        NextPageProblem(list: list, problem: problem)
      }
    }
  }

  private var rows: some View {
    List {
      ForEach(list.rows) { row in
        Button {
          opened = row
        } label: {
          RowSummary(
            object: row.object,
            daoKey: daoKey,
            columns: list.columns,
            chosen: chosen
          )
        }.buttonStyle(.plain).listRowBackground(look.row)
      }
      MoreRows(list: list).listRowBackground(look.row)
    }
  }
}

/// A row on a narrow screen: its name, and under it the values of the other
/// columns of the table.
struct RowSummary<Of: FObject>: View {
  let object: Of
  let daoKey: String
  var columns = Of.tableColumns
  /// The columns that the person wants to see. Each is then shown with its
  /// label.
  var chosen: [any PropertyInfo]?
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: object.toSummary()).lineLimit(2)
      Group {
        if let chosen {
          ForEach(
            chosen.filter {
              ReadRow.isShown($0, object, names.x) && !repeatsTheName($0)
            },
            id: \.name
          ) { column in
            HStack(alignment: .firstTextBaseline, spacing: 4) {
              Text(verbatim: column.label + ":")
              PropertyText(property: column, object: object)
            }
          }
        } else {
          ForEach(others, id: \.name) {
            PropertyText(property: $0, object: object)
          }
        }
      }
      .font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
      UnsentMark(daoKey: daoKey, key: object.key)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .contentShape(.rect)
    .accessibilityElement(children: .combine)
  }

  /// A number, a yes and a no mean nothing without the label of their column,
  /// so they are left out here.
  var others: [any PropertyInfo] {
    Array(
      columns.filter {
        !$0.isBare && ($0.isUnitValue || $0.text(in: object) != nil)
          && !repeatsTheName($0)
      }.prefix(2)
    )
  }

  private func repeatsTheName(_ column: any PropertyInfo) -> Bool {
    column.text(in: object) == object.toSummary()
  }
}

private extension PropertyInfo {
  var isBare: Bool {
    view == .ofItsType
      && (self is Property<Int> || self is Property<Double>
        || self is Property<Bool>)
  }
}

/// Reads the next page when a person comes to the end of the rows.
struct MoreRows<Of: FObject>: View {
  let list: DAOList<Of>

  var body: some View {
    if let problem = list.nextPageProblem {
      NextPageProblem(list: list, problem: problem)
    } else if list.hasMore {
      ProgressView().frame(maxWidth: .infinity).task(id: list.rows.count) {
        await list.loadMore()
      }
    }
  }
}

/// Why the next page did not come, under the rows that did.
struct NextPageProblem<Of: FObject>: View {
  let list: DAOList<Of>
  let problem: any Error

  var body: some View {
    VStack(spacing: 8) {
      Text(verbatim: message(for: problem)).foregroundStyle(.secondary)
      SignInButton(problem: problem).pageButton()
      TryAgainButton { Task { await list.loadMore() } }.pageButton()
    }
    .frame(maxWidth: .infinity)
  }
}

/// Why a list has no rows.
struct ListState<Of: FObject>: View {
  let list: DAOList<Of>

  var body: some View {
    if !list.rows.isEmpty {
      EmptyView()
    } else if !list.isLoaded {
      ProgressView()
    } else if let problem = list.problem {
      ProblemPage(problem: problem) { Task { await list.load() } }
    } else if !list.query.filters.isEmpty {
      ContentUnavailableView {
        Text("No rows match the filters", bundle: #bundle)
      } actions: {
        Button {
          list.query.filters = [:]
        } label: {
          Text("Clear filters", bundle: #bundle)
        }.pageButton()
      }
    } else if !list.query.text.isEmpty {
      ContentUnavailableView.search(text: list.query.text)
    } else {
      ContentUnavailableView { Text("Nothing here yet", bundle: #bundle) }
    }
  }
}

extension View {
  /// The search field. A class with no text to search in has none.
  @ViewBuilder func searches<Of: FObject>(_ list: DAOList<Of>) -> some View {
    if list.canSearch {
      @Bindable var list = list
      searchable(text: $list.query.text)
    } else {
      self
    }
  }

  /// Reads the rows now, and again when the search or the order changes. While
  /// a person types, the server is not asked at each letter.
  func loads<Of: FObject>(_ list: DAOList<Of>) -> some View {
    task(id: list.query) {
      if list.isLoaded, !list.query.text.isEmpty || !list.query.filters.isEmpty
      {
        try? await Task.sleep(for: .milliseconds(250))
      }
      if !Task.isCancelled { await list.load() }
    }
  }
}
