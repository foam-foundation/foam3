/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// A row in a list. A class need not have an `id` property: `key` identifies
/// the row.
struct DAORow<Of: FObject>: Identifiable, Hashable {
  let object: Of
  var id: String { object.key }
}

/// The rows of a DAO, a page at a time, as a person searches and sorts them.
/// The server does the searching and sorting.
@Observable
final class DAOList<Of: FObject> {
  /// What the person searches, filters and sorts by. When it changes, the rows
  /// are read again.
  struct Query: Hashable {
    var text = ""
    /// The condition of each field that has one, by the name of the field.
    var filters: [String: Condition] = [:]
    var order: [ColumnOrder<Of>] = []
  }

  var query = Query()
  private(set) var rows: [DAORow<Of>] = []
  private(set) var isLoaded = false
  private(set) var hasMore = false
  private(set) var isReadingMore = false
  private(set) var problem: (any Error)?

  var canSearch: Bool { !searched.isEmpty }
  /// Why the rows under those on screen did not come.
  var nextPageProblem: (any Error)? {
    hasMore && !isReadingMore ? problem : nil
  }

  /// The query of the rows on screen.
  @ObservationIgnored private var answered: Query?
  let dao: any DAO<Of>
  /// Which rows of the DAO the list is about; nil for all of them. It runs at
  /// each read, because the rows of a junction come and go.
  private let among: Among?
  private let pageSize: Int
  /// The columns of the table, until a person chooses others.
  let columns: [any PropertyInfo]
  /// The texts that a search looks in.
  private let searched: [any PropertyInfo]
  private let order: Order?
  typealias Among = @Sendable () async throws -> Foam.Predicate

  /// The settings of a menu win over those of the model.
  init(
    _ dao: any DAO<Of>,
    among: Among? = nil,
    pageSize: Int = 50,
    columns: [any PropertyInfo]? = nil,
    searched: [any PropertyInfo]? = nil,
    order: Order? = nil
  ) {
    self.dao = dao
    self.among = among
    self.pageSize = pageSize
    self.columns = columns ?? Of.tableColumns
    self.searched = searched ?? Of.searchColumns
    self.order = order
  }

  /// For the same query, it reads at least as many rows as are on screen, so a
  /// person who comes back keeps their place.
  func load() async {
    await read(
      after: [],
      limit: query == answered ? max(pageSize, rows.count) : pageSize
    )
  }

  /// Reads the rows again when the copy on the phone changes. Without a copy
  /// it does nothing: that would take an open connection for each list.
  func follow() async {
    guard dao.traits.contains(.cache) else { return }
    for await _ in dao.signals() { await load() }
  }

  /// Reads the rows of the server, also where the phone has a copy of them.
  func refresh() async {
    // without an answer the list shows the copy
    try? await dao.refresh()
    await load()
  }

  func loadMore() async {
    // the next page of a new query does not belong under the rows of the old
    // one
    guard hasMore, !isReadingMore, query == answered else { return }
    isReadingMore = true
    defer { isReadingMore = false }
    await read(after: rows, limit: pageSize)
  }

  private func read(after shown: [DAORow<Of>], limit: Int) async {
    let asked = query
    do {
      let page = try await filteredDAO(asked).skip(shown.count).limit(limit)
        .select()
      // the answer to an older query is not about the rows that are wanted now
      guard asked == query, !Task.isCancelled else { return }
      // the rows above can have changed while the page was on its way
      let shown = shown.isEmpty ? [] : rows, known = Set(shown.map(\.id))
      rows = shown + page.map(DAORow.init).filter { !known.contains($0.id) }
      hasMore = page.count == limit
      answered = asked
      problem = nil
    } catch is CancellationError {
      return
    } catch {
      guard asked == query else { return }
      problem = error
      // the rows of another query would look like the answer to this one
      if asked != answered { (rows, hasMore, answered) = ([], false, nil) }
    }
    isLoaded = true
  }

  /// Until a person sorts, the order is by the first short text or number of
  /// the table: a name, or a place in an order. The id is neither: the DAO
  /// gives it. When the table has no such column, the newest rows come first.
  private var usual: Order? {
    columns.first {
      ($0 is Property<String> || $0 is Property<Int>) && $0.view == .ofItsType
        && $0.name != "id"
    }.map { ASC($0) }
      ?? columns.first { $0 is Property<Date?> }.map { DESC($0) }
  }

  /// The DAO with the query of the list, or with that query without one of its
  /// filters.
  func filteredDAO(without filter: String? = nil) async throws -> any DAO<Of> {
    var query = query
    if let filter { query.filters[filter] = nil }
    return try await filteredDAO(query)
  }

  private func filteredDAO(_ query: Query) async throws -> any DAO<Of> {
    var filtered = dao
    if let among { filtered = filtered.where(try await among()) }
    for (name, condition) in query.filters {
      for predicate in Of.properties.first(where: { $0.name == name })?
        .predicates(for: condition) ?? []
      {
        filtered = filtered.where(predicate)
      }
    }
    let text = query.text.trimmingCharacters(in: .whitespaces)
    // an OR of nothing is false for every row
    if !text.isEmpty, canSearch {
      filtered = filtered.where(
        OR(searched.map { CONTAINS_IC($0, text) })
      )
    }
    if let order = query.order.first?.foam ?? order ?? usual {
      filtered = filtered.orderBy(order)
    }
    return filtered
  }
}

/// The column that a table is sorted by. The rows come sorted from the server,
/// so nothing is compared here.
struct ColumnOrder<Of: FObject>: SortComparator {
  let column: String
  var order = SortOrder.forward

  func compare(_: DAORow<Of>, _: DAORow<Of>) -> ComparisonResult {
    .orderedSame
  }

  var foam: Order? {
    Of.properties.first { $0.name == column }.map {
      order == .forward ? ASC($0) : DESC($0)
    }
  }
}
