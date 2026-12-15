import type { Category } from '@/types/domain';
import { currency, datePattern, isExpenseLabel, numberValue, periodPattern, stripMoney } from './language';

// Relax phrasing only where the words still support a specific kind of action.
// Money, dates and ledger targets are validated by the registered action.
export const uncertainWrite = /\b(?:never|do not|dont|didnt|did not|not|instead of|except|maybe|either|or|cancel|unless|ignore|test|without|if|might|will|would|should)\b/;

const spendPhrases = /^(?:i )?(?:just )?(?:spent|spend|paid|bought|purchased|grabbed|picked up|splurged on|forked out(?: on)?|dropped|shelled out(?: on)?) (.+)$/;
const purchaseVerb = /^(?:i )?(?:just )?(?:spend|grabbed|picked up|splurged on|forked out(?: on)?|dropped|shelled out(?: on)?)\b/;
const amountFirst = /^(.+?) (?:for|on|at|under) (.+)$/;
const payQuestion = /^(?:what|how much) did i pay (for .+)$/;

type Interpretation = { text: string; kind: 'transaction' | 'query' };

export function interpretPhrasing(text: string, categories: readonly Category[] = []): Interpretation | undefined {
  const query = (value: string): Interpretation => ({ text: value, kind: 'query' });
  const transaction = (value: string): Interpretation => ({ text: value, kind: 'transaction' });
  const spokenQuestion = text.replace(/^(?:tell me|let me know|show me) (?=(?:how much|what|when)\b)/, '');
  const shortQuestion = spokenQuestion.match(/^how much (?:went |did i pay )?(on|at|for) (.+)$/);
  if (shortQuestion) return query('how much did i spend ' + shortQuestion[1] + ' ' + shortQuestion[2]);
  const total = spokenQuestion.match(/^(?:show me |tell me )?(?:my )?(?:spending|total spending|expenses) (.+)$/)?.[1];
  if (total && (total.match(periodPattern)?.[0] === total || /^(?:on|at|for) .+/.test(total))) {
    return query('how much did i spend ' + total);
  }
  const pay = spokenQuestion.match(payQuestion)?.[1];
  if (pay) return query('how much did i spend ' + pay);
  const paidOverPeriod = spokenQuestion.match(/^how much (?:did i|have i) (?:paid|pay) ((?:for|on|at) .+)$/)?.[1];
  if (paidOverPeriod) return query('how much did i spend ' + paidOverPeriod.replace(/ over the (?=(?:last|past) )/, ' '));
  const balance = spokenQuestion.match(/^(?:how much (?:money )?is (?:left )?in|whats (?:left )?in) (?:my |the )?(.{1,66})$/)?.[1];
  if (balance) return query('what is my ' + balance + ' balance');
  if (spokenQuestion !== text) return query(spokenQuestion);
  if (/^(?:anything|any bills|any payments) (?:coming up|due soon)$|^(?:any subscriptions (?:coming up|renewing soon)|whats due next|which bills are due next)$/.test(text)) {
    return query('what bills are coming up');
  }
  if (/^.{1,80} balance$/.test(text) && !/^(?:what|how|show)\b/.test(text)) return query('show ' + text);
  if (uncertainWrite.test(text) || /\b(?:every|usually|habitually)\b/.test(text)) return undefined;

  const recent = text.match(/^(?:i )?(?:just|already) (spent|paid|bought|purchased) (.+)$/);
  if (recent) return transaction('i ' + recent[1] + ' ' + recent[2]);
  const meal = text.match(/^i (?:just )?had (?:a |an )?(.+?) for (.+)$/);
  if (meal && isExpenseLabel(meal[1], categories) && numberValue(meal[2])) {
    return transaction('i spent ' + meal[2] + ' on ' + meal[1]);
  }
  const gas = text.match(/^it cost me (.+?) to (?:fill up|fill the tank)$/);
  if (gas && numberValue(gas[1])) return transaction('i spent ' + gas[1] + ' on fuel');

  // A fronted date or account can qualify an otherwise familiar purchase.
  const date = text.match(datePattern);
  if (date?.index === 0) {
    const purchase = text.slice(date[0].length).trim().match(spendPhrases);
    if (purchase) return transaction('i spent ' + purchase[1] + ' ' + date[0]);
  }
  const frontAccount = text.match(/^(?:from|using) (.+?) ((?:i )?(?:spent|paid|bought) .+)$/);
  if (frontAccount) return transaction(frontAccount[2] + ' from ' + frontAccount[1]);

  if (purchaseVerb.test(text)) {
    const purchase = text.match(spendPhrases)?.[1];
    if (purchase && numberValue(purchase)) return transaction('i spent ' + purchase);
  }
  const fill = text.match(/^(?:i )?(?:just )?(?:filled up|gassed up) (?:for )?(.+)$/)?.[1];
  if (fill && numberValue(fill)) return transaction('i spent on fuel ' + fill);

  const cost = text.match(/^(.+?) (?:cost me|cost|came to|set me back) (.+)$/);
  if (cost && numberValue(cost[2])) return transaction('i spent on ' + cost[1] + ' ' + cost[2]);
  const purchaseTotal = text.match(/^([a-z][a-z ]{1,34}?) (?:was|were|came out to) (.+)$/);
  if (purchaseTotal && (currency(purchaseTotal[2]) || /\b(?:from|using) [a-z]/.test(purchaseTotal[2])) &&
    numberValue(purchaseTotal[2].split(/ (?:from|using) /)[0])) {
    return transaction('i spent on ' + purchaseTotal[1] + ' ' + purchaseTotal[2]);
  }
  const cardPurchase = text.match(/^(?:i )?used (?:my )?(.+?) to (?:pay|spend) (.+)$/);
  if (cardPurchase && numberValue(cardPurchase[2])) {
    return transaction('i spent ' + cardPurchase[2] + ' using ' + cardPurchase[1]);
  }
  const paycheck = text.match(/^(?:my )?(?:paycheck|pay cheque|salary|wages) (?:came in|landed|hit) (?:for |at )?(.+)$/);
  if (paycheck && numberValue(paycheck[1])) return transaction('i received as salary ' + paycheck[1]);

  // A fragment needs a currency as well as a purpose, so a bare number
  // or a reference such as "chapter 12 for class" is never a transaction.
  const fragment = text.match(amountFirst);
  if (fragment && !stripMoney(fragment[1]) && currency(fragment[1]) && numberValue(fragment[1])) {
    return transaction('i spent ' + fragment[1] + ' on ' + fragment[2]);
  }
  const compact = text.split(/ (?:from|using|via|out of) /)[0].replace(datePattern, '').trim();
  if (isExpenseLabel(stripMoney(compact), categories) && currency(compact) && numberValue(compact)) {
    return transaction('i spent ' + text);
  }
  return undefined;
}
