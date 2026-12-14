package com.pochette.assistants

import android.app.PendingIntent
import androidx.annotation.RequiresApi
import androidx.appfunctions.AppFunctionDeclaration
import androidx.appfunctions.AppFunctionInvalidArgumentException
import androidx.appfunctions.AppFunctionService
import androidx.appfunctions.AppFunctionServiceEntryPoint
import com.pochette.voice.AssistantHandoff
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@RequiresApi(36)
@AppFunctionServiceEntryPoint(
  serviceName = "PochetteAppFunctionService",
  appFunctionXmlFileName = "pochette_app_functions",
)
abstract class PochetteAppFunctions : AppFunctionService() {
  /**
   * Prepare an expense, income, internal ledger transfer, fuel expense, or maintenance expense.
   * The returned action opens a private Pochette review. The user must confirm in the app.
   *
   * @param kind One of expense, income, transfer, fuel, or maintenance.
   * @param amount Optional decimal amount, such as 25.50, without a currency symbol.
   * @param currency Optional three-letter currency code, such as USD or LBP.
   * @param account Optional exact name of the wallet that pays or receives the amount.
   * @param destination Optional receiving wallet name for an internal transfer.
   * @param category Optional category name for income or an expense.
   * @param vehicle Optional vehicle name for fuel or maintenance.
   * @return A one-time action to open the protected review screen.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun prepareTransaction(
    kind: String, amount: String?, currency: String?, account: String?, destination: String?,
    category: String?, vehicle: String?
  ): PendingIntent = handOff(kind, setOf("expense", "income", "transfer", "fuel", "maintenance"), mapOf(
    "amount" to amount, "currency" to currency, "account" to account, "destination" to destination,
    "category" to category, "vehicle" to vehicle
  ))

  /**
   * Open a private financial insight in Pochette. This function does not return financial data.
   *
   * @param insight One of spending, vehicle-spending, balance, net-worth, budget-status, or goal-status.
   * @param period Optional spending period such as this month, last month, this week, or today.
   * @param category Optional exact spending category name.
   * @param vehicle Optional exact vehicle name.
   * @param account Optional exact wallet name for a balance.
   * @param budget Optional exact budget name.
   * @param goal Optional exact savings goal name.
   * @return A one-time action to open the private result.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun showInsight(
    insight: String, period: String?, category: String?, vehicle: String?, account: String?, budget: String?, goal: String?
  ): PendingIntent = handOff(insight,
    setOf("spending", "vehicle-spending", "balance", "net-worth", "budget-status", "goal-status"),
    mapOf("period" to period, "category" to category, "vehicle" to vehicle, "account" to account, "budget" to budget, "goal" to goal)
  )

  /**
   * Open a Pochette screen after the user unlocks the app.
   *
   * @param page One of home, voice, wallet, activity, budgets, savings, or vehicles.
   * @param account Optional exact wallet name when opening a wallet.
   * @return A one-time action to open the screen.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun openPage(page: String, account: String?): PendingIntent =
    handOff(page, setOf("home", "voice", "wallet", "activity", "budgets", "savings", "vehicles"), mapOf("account" to account))

  private suspend fun handOff(
    action: String, allowed: Set<String>, inputs: Map<String, String?>
  ): PendingIntent = withContext(Dispatchers.IO) {
    if (action !in allowed || inputs.values.any { it != null && (it.length > 120 || it.any(Char::isISOControl)) }) {
      throw AppFunctionInvalidArgumentException("Choose a supported action and shorter inputs.")
    }
    AssistantHandoff.prepare(applicationContext, action, inputs)
  }
}
