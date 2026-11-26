// Verbatim copy of index.html lines 793–961 at commit 99b8282. Do not edit.
// Wrapped so the global state S can be injected. Reference for parity tests only.
module.exports = function legacy(S) {
const TAX = {
  taxYear: '2026/27',
  updated: 'Autumn Budget 2025 (26 November 2025)',
  pa: 12570, basicLimit: 50270, higherLimit: 125140,
  basic: 0.20, higher: 0.40, additional: 0.45,
  divAllowance: 500, divBasic: 0.1075, divHigher: 0.3575, divAdditional: 0.3935,
  psaHigher: 500, psaBasic: 1000,
  niThresh: 12570, niUEL: 50270, ni1: 0.08, ni2: 0.02, niSelf1: 0.06,
  annualAllowance: 60000,
};

// Scotland rates — kept in code, not exposed in UI yet
const TAX_SCOT = {
  pa: 12570, higherLimit: 125140, additional: 0.48,
  bands: [
    { from: 0,     to: 2306,   rate: 0.19 },
    { from: 2306,  to: 13991,  rate: 0.20 },
    { from: 13991, to: 31092,  rate: 0.21 },
    { from: 31092, to: 62430,  rate: 0.42 },
    { from: 62430, to: 125140, rate: 0.45 },
    { from: 125140,to: Infinity,rate: 0.48 },
  ],
};

function getPA(income) {
  if (income <= 100000) return TAX.pa;
  return Math.max(0, TAX.pa - Math.floor((income - 100000) / 2));
}

function incomeTax(taxable, pa, bandExt = 0) {
  if (taxable <= 0) return 0;
  const above = Math.max(0, taxable - pa);
  const BRB = TAX.basicLimit - TAX.pa + bandExt;    // basic-rate band, extended by gross RAS contributions
  const higherTop = TAX.higherLimit - pa + bandExt; // additional-rate threshold, extended likewise
  const b = Math.min(above, BRB) * TAX.basic;
  const h = Math.min(Math.max(0, above - BRB), Math.max(0, higherTop - BRB)) * TAX.higher;
  const a = Math.max(0, above - higherTop) * TAX.additional;
  return b + h + a;
}

function calcNI(salary) {
  if (salary <= TAX.niThresh) return 0;
  const b1 = Math.min(salary - TAX.niThresh, TAX.niUEL - TAX.niThresh) * TAX.ni1;
  const b2 = Math.max(0, salary - TAX.niUEL) * TAX.ni2;
  return b1 + b2;
}

// Class 4 NI for the self-employed: 6% between the lower and upper profits limits, 2% above.
// Pension contributions do not reduce Class 4, so this runs on full profit.
function calcNI4(profit) {
  if (profit <= TAX.niThresh) return 0;
  const b1 = Math.min(profit - TAX.niThresh, TAX.niUEL - TAX.niThresh) * TAX.niSelf1;
  const b2 = Math.max(0, profit - TAX.niUEL) * TAX.ni2;
  return b1 + b2;
}

function getGrossSalary() {
  if (S.earningType === 'paye') return S.salary;
  return S.selfIncome;
}

// "salary" for employed, "profit" for self-employed — used in contribution copy.
function incomeWord() { return S.earningType === 'self' ? 'profit' : 'salary'; }

function runEngine({ salary, empContrib, employerPct, dividends, savings, rental }) {
  // The contribution method drives the whole model.
  // Net pay and salary sacrifice reduce taxable income directly.
  // Relief at source (RAS) does not: it extends the tax bands by the gross
  // contribution and restores the personal allowance via adjusted net income,
  // while the provider adds 20% inside the pension. Self-employed is always RAS.
  const method = S.earningType === 'self' ? 'ras' : S.contribMethod;
  const isRAS = method === 'ras';
  // Tax relief only applies to contributions up to the annual allowance, and
  // never above relevant earnings. Anything beyond that gets no relief.
  const relievable = Math.min(empContrib, TAX.annualAllowance, salary + (rental || 0));
  const excess = Math.max(0, empContrib - relievable);
  const deduct = isRAS ? 0 : relievable;
  const bandExt = isRAS ? relievable : 0;

  const gross = salary + (dividends||0) + (savings||0) + (rental||0);
  const ani = Math.max(0, gross - relievable);   // adjusted net income: only relievable contributions reduce it
  const nonSavings = Math.max(0, salary + (rental||0) - deduct);
  const taxable = Math.max(0, gross - deduct);
  const pa = getPA(ani);

  const BRB = TAX.basicLimit - TAX.pa + bandExt;    // basic-rate band on taxable income
  const higherTop = TAX.higherLimit - pa + bandExt; // additional-rate threshold in taxable-income terms

  const nonSavingsTaxable = Math.max(0, nonSavings - pa);
  const nsBasic = Math.min(nonSavingsTaxable, BRB);
  const nsHigher = Math.min(Math.max(0, nonSavingsTaxable - BRB), Math.max(0, higherTop - BRB));
  const nsAdditional = Math.max(0, nonSavingsTaxable - higherTop);
  const nonSavingsItax = nsBasic * TAX.basic + nsHigher * TAX.higher + nsAdditional * TAX.additional;

  const savingsAmt = savings || 0;
  const paUsedByNonSavings = Math.min(pa, nonSavings);
  const remainingPA = Math.max(0, pa - paUsedByNonSavings);
  const savingsAbovePA = Math.max(0, savingsAmt - remainingPA);
  const nonSavingsAbovePA = Math.max(0, nonSavings - pa);
  const basicRemainingAfterNonSavings = Math.max(0, BRB - nonSavingsAbovePA);
  const higherRemainingAfterNonSavings = Math.max(0, (higherTop - BRB) - Math.max(0, nonSavingsAbovePA - BRB));
  // PSA band is set by total income, not non-savings income alone.
  const psa = taxable <= TAX.basicLimit + bandExt ? TAX.psaBasic : taxable <= TAX.higherLimit + bandExt ? TAX.psaHigher : 0;
  const savingsTaxable = Math.max(0, savingsAbovePA - psa);
  const savingsInBasic = Math.min(savingsTaxable, basicRemainingAfterNonSavings);
  const savingsInHigher = Math.min(Math.max(0, savingsTaxable - basicRemainingAfterNonSavings), higherRemainingAfterNonSavings);
  const savingsInAdditional = Math.max(0, savingsTaxable - basicRemainingAfterNonSavings - higherRemainingAfterNonSavings);
  const st = savingsInBasic * TAX.basic + savingsInHigher * TAX.higher + savingsInAdditional * TAX.additional;

  const incomeBeforeDivs = nonSavings + savingsAmt;
  const incomeAbovePABeforeDivs = Math.max(0, incomeBeforeDivs - pa);
  const remBasicForDivs = Math.max(0, BRB - incomeAbovePABeforeDivs);
  const remHigherForDivs = Math.max(0, higherTop - Math.max(BRB, incomeAbovePABeforeDivs));
  const divTaxable = Math.max(0, (dividends||0) - TAX.divAllowance);
  const dt = divTaxable > 0
    ? Math.min(divTaxable, remBasicForDivs) * TAX.divBasic
      + Math.min(Math.max(0, divTaxable - remBasicForDivs), remHigherForDivs) * TAX.divHigher
      + Math.max(0, divTaxable - remBasicForDivs - remHigherForDivs) * TAX.divAdditional
    : 0;

  // Salary sacrifice reduces NI-able pay, but only up to the relievable amount.
  const niBase = method === 'sacrifice' ? Math.max(0, salary - relievable) : salary;
  const ni = S.earningType === 'self' ? calcNI4(salary) : calcNI(niBase);
  const totalTax = nonSavingsItax + st + dt + ni;

  // Cash the user actually hands over. RAS relief only applies to the relievable part.
  const userPays = isRAS ? (relievable * (1 - TAX.basic) + excess) : empContrib;
  const takeHome = gross - userPays - totalTax;

  // Relief. Net pay and sacrifice: all in payroll, automatic.
  // RAS: 20% added at source by the provider on the relievable amount only.
  const rasAtSource = isRAS ? relievable * TAX.basic : 0;
  const noContribTax = incomeTax(gross, getPA(gross));
  const withContribTax = isRAS ? incomeTax(gross, pa, relievable) : incomeTax(taxable, pa);
  const itaxRelief = Math.max(0, noContribTax - withContribTax);

  // Salary sacrifice also saves National Insurance, on the relievable amount.
  const niSaved = method === 'sacrifice' ? calcNI(salary) - calcNI(Math.max(0, salary - relievable)) : 0;
  const relief = itaxRelief + niSaved + rasAtSource;

  // The part that must be actively claimed via self-assessment (RAS only).
  const saRelief = isRAS ? itaxRelief : 0;
  const is60 = ani > 100000 && ani < 125140;

  return {
    takeHome: Math.round(takeHome),
    takeHomeMonthly: Math.round(takeHome / 12),
    itax: Math.round(nonSavingsItax), ni: Math.round(ni), dt: Math.round(dt), st: Math.round(st),
    totalTax: Math.round(totalTax),
    totalPension: Math.round(empContrib + salary * (employerPct||0) / 100),
    employerAmt: Math.round(salary * (employerPct||0) / 100),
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
  const annual = empContrib + salary * (employerPct||0) / 100;
  let pot = existing || 0;
  for (let i = 0; i < years; i++) pot = (pot + annual) * (1 + growth);
  return Math.round(pot);
}
  return { TAX, runEngine, projectPot, getPA, incomeTax, calcNI, calcNI4 };
};
