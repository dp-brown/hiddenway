// Step 2 of the rebuild: the legacy single-contribution engine, parameterised.
// Same arithmetic as index.html (commit 99b8282), with the rates table and the
// two pieces of global state (earning type, method) passed in.
// Proven against the verbatim copy by test/parity.test.js. Do not change the
// arithmetic here; the stack engine (engine/engine.js) supersedes it.

function assertSupported(R) {
  if (R.property.taxedWith !== 'nonSavings') {
    throw new Error(`Rates table ${R.id}: rental taxed at its own rates is not implemented yet.`);
  }
}

function getPA(income, R) {
  if (income <= R.taperThreshold) return R.personalAllowance;
  return Math.max(0, R.personalAllowance - Math.floor((income - R.taperThreshold) / 2));
}

function incomeTax(taxable, pa, bandExt, R) {
  bandExt = bandExt || 0;
  if (taxable <= 0) return 0;
  const above = Math.max(0, taxable - pa);
  const BRB = R.basicRateLimit - R.personalAllowance + bandExt;
  const higherTop = R.additionalRateThreshold - pa + bandExt;
  const b = Math.min(above, BRB) * R.nonSavings.basic;
  const h = Math.min(Math.max(0, above - BRB), Math.max(0, higherTop - BRB)) * R.nonSavings.higher;
  const a = Math.max(0, above - higherTop) * R.nonSavings.additional;
  return b + h + a;
}

function calcNI(salary, R) {
  const n = R.ni;
  if (salary <= n.primaryThreshold) return 0;
  const b1 = Math.min(salary - n.primaryThreshold, n.upperEarningsLimit - n.primaryThreshold) * n.main;
  const b2 = Math.max(0, salary - n.upperEarningsLimit) * n.upper;
  return b1 + b2;
}

function calcNI4(profit, R) {
  const n = R.ni;
  if (profit <= n.class4Lower) return 0;
  const b1 = Math.min(profit - n.class4Lower, n.class4Upper - n.class4Lower) * n.class4Main;
  const b2 = Math.max(0, profit - n.class4Upper) * n.class4UpperRate;
  return b1 + b2;
}

// opts: { earningType: 'paye' | 'self', method: 'ras' | 'net_pay' | 'sacrifice' }
function runEngine({ salary, empContrib, employerPct, dividends, savings, rental }, opts, R) {
  assertSupported(R);
  const method = opts.earningType === 'self' ? 'ras' : opts.method;
  const isRAS = method === 'ras';
  const relievable = Math.min(empContrib, R.annualAllowance, salary + (rental || 0));
  const excess = Math.max(0, empContrib - relievable);
  const deduct = isRAS ? 0 : relievable;
  const bandExt = isRAS ? relievable : 0;

  const gross = salary + (dividends || 0) + (savings || 0) + (rental || 0);
  const ani = Math.max(0, gross - relievable);
  const nonSavings = Math.max(0, salary + (rental || 0) - deduct);
  const taxable = Math.max(0, gross - deduct);
  const pa = getPA(ani, R);

  const BRB = R.basicRateLimit - R.personalAllowance + bandExt;
  const higherTop = R.additionalRateThreshold - pa + bandExt;

  const nonSavingsTaxable = Math.max(0, nonSavings - pa);
  const nsBasic = Math.min(nonSavingsTaxable, BRB);
  const nsHigher = Math.min(Math.max(0, nonSavingsTaxable - BRB), Math.max(0, higherTop - BRB));
  const nsAdditional = Math.max(0, nonSavingsTaxable - higherTop);
  const nonSavingsItax = nsBasic * R.nonSavings.basic + nsHigher * R.nonSavings.higher + nsAdditional * R.nonSavings.additional;

  const savingsAmt = savings || 0;
  const paUsedByNonSavings = Math.min(pa, nonSavings);
  const remainingPA = Math.max(0, pa - paUsedByNonSavings);
  const savingsAbovePA = Math.max(0, savingsAmt - remainingPA);
  const nonSavingsAbovePA = Math.max(0, nonSavings - pa);
  const basicRemainingAfterNonSavings = Math.max(0, BRB - nonSavingsAbovePA);
  const higherRemainingAfterNonSavings = Math.max(0, (higherTop - BRB) - Math.max(0, nonSavingsAbovePA - BRB));
  const psa = taxable <= R.basicRateLimit + bandExt ? R.personalSavingsAllowance.basic
    : taxable <= R.additionalRateThreshold + bandExt ? R.personalSavingsAllowance.higher
    : R.personalSavingsAllowance.additional;
  const savingsTaxable = Math.max(0, savingsAbovePA - psa);
  const savingsInBasic = Math.min(savingsTaxable, basicRemainingAfterNonSavings);
  const savingsInHigher = Math.min(Math.max(0, savingsTaxable - basicRemainingAfterNonSavings), higherRemainingAfterNonSavings);
  const savingsInAdditional = Math.max(0, savingsTaxable - basicRemainingAfterNonSavings - higherRemainingAfterNonSavings);
  const st = savingsInBasic * R.savings.basic + savingsInHigher * R.savings.higher + savingsInAdditional * R.savings.additional;

  const incomeBeforeDivs = nonSavings + savingsAmt;
  const incomeAbovePABeforeDivs = Math.max(0, incomeBeforeDivs - pa);
  const remBasicForDivs = Math.max(0, BRB - incomeAbovePABeforeDivs);
  const remHigherForDivs = Math.max(0, higherTop - Math.max(BRB, incomeAbovePABeforeDivs));
  const divTaxable = Math.max(0, (dividends || 0) - R.dividendAllowance);
  const dt = divTaxable > 0
    ? Math.min(divTaxable, remBasicForDivs) * R.dividends.basic
      + Math.min(Math.max(0, divTaxable - remBasicForDivs), remHigherForDivs) * R.dividends.higher
      + Math.max(0, divTaxable - remBasicForDivs - remHigherForDivs) * R.dividends.additional
    : 0;

  const niBase = method === 'sacrifice' ? Math.max(0, salary - relievable) : salary;
  const ni = opts.earningType === 'self' ? calcNI4(salary, R) : calcNI(niBase, R);
  const totalTax = nonSavingsItax + st + dt + ni;

  const userPays = isRAS ? (relievable * (1 - R.reliefAtSourceRate) + excess) : empContrib;
  const takeHome = gross - userPays - totalTax;

  const rasAtSource = isRAS ? relievable * R.reliefAtSourceRate : 0;
  const noContribTax = incomeTax(gross, getPA(gross, R), 0, R);
  const withContribTax = isRAS ? incomeTax(gross, pa, relievable, R) : incomeTax(taxable, pa, 0, R);
  const itaxRelief = Math.max(0, noContribTax - withContribTax);

  const niSaved = method === 'sacrifice' ? calcNI(salary, R) - calcNI(Math.max(0, salary - relievable), R) : 0;
  const relief = itaxRelief + niSaved + rasAtSource;
  const saRelief = isRAS ? itaxRelief : 0;
  const is60 = ani > R.taperThreshold && ani < R.additionalRateThreshold;

  return {
    takeHome: Math.round(takeHome),
    takeHomeMonthly: Math.round(takeHome / 12),
    itax: Math.round(nonSavingsItax), ni: Math.round(ni), dt: Math.round(dt), st: Math.round(st),
    totalTax: Math.round(totalTax),
    totalPension: Math.round(empContrib + salary * (employerPct || 0) / 100),
    employerAmt: Math.round(salary * (employerPct || 0) / 100),
    relief: Math.round(relief),
    niSaved: Math.round(niSaved),
    method,
    saRelief: Math.round(saRelief),
    pa: Math.round(pa),
    effectiveRate: Math.round((totalTax / Math.max(1, gross)) * 100),
    is60, gross: Math.round(gross),
    ani: Math.round(ani), userPays: Math.round(userPays),
    excess: Math.round(excess), relievable: Math.round(relievable),
  };
}

function projectPot({ salary, empContrib, employerPct, existing, years, growth = 0.05 }) {
  const annual = empContrib + salary * (employerPct || 0) / 100;
  let pot = existing || 0;
  for (let i = 0; i < years; i++) pot = (pot + annual) * (1 + growth);
  return Math.round(pot);
}

module.exports = { getPA, incomeTax, calcNI, calcNI4, runEngine, projectPot };
