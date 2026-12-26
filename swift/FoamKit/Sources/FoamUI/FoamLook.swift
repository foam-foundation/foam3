/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import SwiftUI

/// The two surfaces of a list or a form, in the colors of the app. The accent
/// color is the app's tint.
public struct FoamLook: Equatable, Sendable {
  let page: Color?
  let row: Color?

  public init(page: Color? = nil, row: Color? = nil) {
    self.page = page
    self.row = row
  }
}

extension EnvironmentValues {
  @Entry public var foamLook = FoamLook()
  /// What the app puts on every sheet that these screens open, such as its
  /// question to sign in again: iOS can show that question only from the top
  /// sheet.
  @Entry public var foamSheet: (any ViewModifier)?
  /// When a screen sets this to true, the app asks the person to sign in again.
  /// Without it, a problem has no button for that.
  @Entry public var isAskingToSignIn: Binding<Bool>?
}

extension View {
  func foamList() -> some View { modifier(OnPage()) }
  func foamSheet() -> some View { modifier(OnSheet()) }
}

private struct OnSheet: ViewModifier {
  @Environment(\.foamSheet) private var app

  func body(content: Content) -> some View {
    if let app { Self.put(app, on: content) } else { content }
  }

  private static func put(_ app: some ViewModifier, on content: Content)
    -> AnyView {
    AnyView(content.modifier(app))
  }
}

private struct OnPage: ViewModifier {
  @Environment(\.foamLook) private var look

  func body(content: Content) -> some View {
    content.scrollContentBackground(look.page == nil ? .automatic : .hidden)
      .background { look.page?.ignoresSafeArea() }
  }
}
