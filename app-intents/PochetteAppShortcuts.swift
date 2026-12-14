import AppIntents
import Foundation

enum PochetteTransactionKind: String, AppEnum {
  case expense, income, transfer, fuel, maintenance
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Transaction type"
  static let caseDisplayRepresentations: [Self: DisplayRepresentation] = [
    .expense: "Expense", .income: "Income", .transfer: "Transfer",
    .fuel: "Fuel expense", .maintenance: "Maintenance expense"
  ]
}

struct PreparePochetteTransaction: AppIntent {
  static let title: LocalizedStringResource = "Review a transaction"
  static let description = IntentDescription("Open Pochette to review a local transaction before saving.")
  static let openAppWhenRun = true
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication
  @Parameter(title: "Type", default: .expense) var kind: PochetteTransactionKind
  @Parameter(title: "Amount") var amount: Double?
  @Parameter(title: "Currency code") var currency: String?
  @Parameter(title: "Wallet name") var account: String?
  @Parameter(title: "Receiving wallet name") var destination: String?
  @Parameter(title: "Category name") var category: String?
  @Parameter(title: "Vehicle name") var vehicle: String?

  init() {}
  init(_ kind: PochetteTransactionKind) { self.kind = kind }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    var inputs = ["currency": currency, "account": account, "destination": destination,
      "category": category, "vehicle": vehicle].compactMapValues { $0 }
    if let amount, amount.isFinite, amount > 0, amount < 100_000_000_000_000 {
      inputs["amount"] = NSDecimalNumber(value: amount).stringValue
    }
    PochetteSiriInbox.shared.enqueue(kind.rawValue, inputs: inputs)
    return .result(dialog: "Review the transaction in Pochette.")
  }
}

enum PochetteInsight: String, AppEnum {
  case spending, balance, netWorth = "net-worth", budgets = "budget-status"
  case savings = "goal-status", vehicle = "vehicle-spending"
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Insight"
  static let caseDisplayRepresentations: [Self: DisplayRepresentation] = [
    .spending: "Spending", .balance: "Balance", .netWorth: "Net worth", .budgets: "Remaining budgets",
    .savings: "Savings progress", .vehicle: "Vehicle spending"
  ]
}

enum PochettePeriod: String, AppEnum {
  case month = "this month", lastMonth = "last month", week = "this week", lastWeek = "last week", today
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Period"
  static let caseDisplayRepresentations: [Self: DisplayRepresentation] = [
    .month: "This month", .lastMonth: "Last month", .week: "This week", .lastWeek: "Last week", .today: "Today"
  ]
}

struct ShowPochetteInsight: AppIntent {
  static let title: LocalizedStringResource = "Show a financial insight"
  static let openAppWhenRun = true
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication
  @Parameter(title: "Insight", default: .spending) var insight: PochetteInsight
  @Parameter(title: "Period") var period: PochettePeriod?
  @Parameter(title: "Category name") var category: String?
  @Parameter(title: "Wallet name") var account: String?
  @Parameter(title: "Budget name") var budget: String?
  @Parameter(title: "Savings goal name") var goal: String?
  @Parameter(title: "Vehicle name") var vehicle: String?

  func perform() async throws -> some IntentResult & ProvidesDialog {
    PochetteSiriInbox.shared.enqueue(insight.rawValue, inputs:
      ["period": period?.rawValue, "category": category, "account": account,
        "budget": budget, "goal": goal, "vehicle": vehicle].compactMapValues { $0 })
    return .result(dialog: "See the result in Pochette.")
  }
}

enum PochetteDestination: String, AppEnum {
  case voice, home, wallet, activity, budgets, savings, vehicles
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Page"
  static let caseDisplayRepresentations: [Self: DisplayRepresentation] = [
    .voice: "Voice", .home: "Dashboard", .wallet: "Wallet", .activity: "Activity",
    .budgets: "Budgets", .savings: "Savings goals", .vehicles: "Vehicles"
  ]
}

struct OpenPochettePage: AppIntent {
  static let title: LocalizedStringResource = "Open a Pochette page"
  static let openAppWhenRun = true
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication
  @Parameter(title: "Page", default: .voice) var destination: PochetteDestination
  @Parameter(title: "Wallet name") var wallet: String?

  init() {}
  init(_ destination: PochetteDestination) { self.destination = destination }

  func perform() async throws -> some IntentResult {
    PochetteSiriInbox.shared.enqueue(destination.rawValue, inputs: wallet.map { ["account": $0] } ?? [:])
    return .result()
  }
}

struct PochetteAppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: PreparePochetteTransaction(.expense),
      phrases: ["Add an expense in \(.applicationName)", "Record a purchase in \(.applicationName)"],
      shortTitle: "Add expense", systemImageName: "minus.circle")
    AppShortcut(intent: PreparePochetteTransaction(.income),
      phrases: ["Record income in \(.applicationName)", "Log salary in \(.applicationName)"],
      shortTitle: "Add income", systemImageName: "plus.circle")
    AppShortcut(intent: PreparePochetteTransaction(.transfer),
      phrases: ["Prepare a transfer in \(.applicationName)"],
      shortTitle: "Prepare transfer", systemImageName: "arrow.left.arrow.right")
    AppShortcut(intent: PreparePochetteTransaction(.fuel),
      phrases: ["Log fuel in \(.applicationName)", "Record a fuel expense in \(.applicationName)"],
      shortTitle: "Log fuel", systemImageName: "fuelpump")
    AppShortcut(intent: ShowPochetteInsight(),
      phrases: ["Show my \(\.$insight) in \(.applicationName)", "Show spending in \(.applicationName)"],
      shortTitle: "Show insights", systemImageName: "chart.bar")
    AppShortcut(intent: OpenPochettePage(.voice),
      phrases: ["Start Voice in \(.applicationName)", "Open \(\.$destination) in \(.applicationName)"],
      shortTitle: "Open Pochette", systemImageName: "waveform")
  }
}
