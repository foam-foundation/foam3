/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import FoamUI
import SwiftUI

@main
struct BarnsApp: App {
  private let x = Context(box: farm, models: Context.served)

  var body: some Scene {
    WindowGroup {
      TabView {
        Tab("Barns", systemImage: "house") {
          NavigationStack {
            DAOController(x: x, daoKey: "barnDAO", title: "Barns")
          }
        }
        Tab("Gates", systemImage: "door.left.hand.closed") {
          NavigationStack {
            DAOController(x: x, daoKey: "gateDAO", title: "Gates")
          }
        }
      }
    }
  }
}

/// Barns and gates in memory, for a first look with no server.
let farm = MemoryBox([
  "barnDAO": [
    Barn {
      $0.id = "1"; $0.name = "North barn"; $0.town = "Souris"; $0.stalls = 12;
      $0.horses = 9
      $0.address = Address {
        $0.street = "12 Shore Road"; $0.postalCode = "C0A 2B0"
      }
      $0.repairs = [Repair { $0.what = "New roof" }]
    },
    Barn {
      $0.id = "2"; $0.name = "Old barn"; $0.town = "Montague"; $0.stalls = 6;
      $0.state = .CLOSED; $0.reason = "The roof leaks."
    }
  ],
  "gateDAO": [
    Gate {
      $0.id = "1"; $0.name = "Main gate"; $0.width = 4.2; $0.barnId = "1"
    },
    Gate {
      $0.id = "2"; $0.name = "Side gate"; $0.width = 1.1; $0.barnId = "1"
    }
  ],
  // the menu of the gates, as in a menus.jrl
  "menuDAO": [
    Menu {
      $0.id = "gates"; $0.label = "Gates"
      $0.handler = [
        "class": "foam.core.menu.DAOMenu2", "config": ["daoKey": "gateDAO"]
      ]
    }
  ]
])
