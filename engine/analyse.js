// Step 4: bands and states, the After top-up, income after tax and NI,
// left in your pocket, and the relief breakdown.
// Every displayed figure is a whole pound, and every total is built from the
// rounded parts beneath it, so each row adds up on screen.

const E = require('./engine.js');

const r = Math.round;
const PROXIMITY_WINDOW = 10000;   // Band A: show the distance when gross income is this close

function reliefMethod(layers) {
  const payroll = layers.sacrifice + layers.netPay > 0;
  const ras = layers.ras > 0;
  return payroll && ras ? 'mixed' : payroll ? 'payroll' : ras ? 'ras' : 'none';
}

function column(n, R, topUpGross) {
  const { position: P, relief } = E.computeStack(n, R, topUpGross);
  const L = n.layers;
  const topUpNet = topUpGross * (1 - R.reliefAtSourceRate);

  const grossIncome = r(P.grossIncome);
  const contributionsGross = {
    sacrifice: r(L.sacrifice), netPay: r(L.netPay), reliefAtSource: r(L.ras), topUp: r(topUpGross),
  };
  const pensionGross = contributionsGross.sacrifice + contributionsGross.netPay
    + contributionsGross.reliefAtSource + contributionsGross.topUp;
  const giftAidGross = r(L.giftAid);
  const incomeTax = r(P.incomeTax);
  const ni = r(P.ni);
  const incomeAfterTaxAndNI = grossIncome - incomeTax - ni;

  const paid = {
    sacrifice: r(L.sacrifice), netPay: r(L.netPay),           // gross: never reaches pay
    reliefAtSource: r(L.rasNet), giftAid: r(L.giftAidNet),    // net: leaves the bank
    topUp: r(topUpNet),
  };
  const paidTotal = paid.sacrifice + paid.netPay + paid.reliefAtSource + paid.giftAid + paid.topUp;

  const rel = {
    payroll: r(relief.payroll), sacrificeNI: r(relief.sacrificeNI),
    addedToPot: r(relief.rasTopUp), toClaim: r(relief.rasClaim), giftAidToClaim: r(relief.giftAidClaim),
  };
  rel.total = rel.payroll + rel.addedToPot + rel.toClaim;

  return {
    grossIncome,
    contributionsGross, pensionGross, giftAidGross,
    ani: grossIncome - pensionGross - giftAidGross,           // the ANI row, built from its parts
    aniExact: P.ani,
    personalAllowance: r(P.pa),
    incomeTax, ni, taxAndNI: incomeTax + ni,
    taxDetail: { nonSavings: r(P.nonSavingsTax), savings: r(P.savingsTax), dividends: r(P.dividendTax) },
    incomeAfterTaxAndNI,
    incomeAfterTaxAndNIMonthly: r(incomeAfterTaxAndNI / 12),
    paid, paidTotal,
    leftInPocket: incomeAfterTaxAndNI - paidTotal,
    relief: rel,
    reliefMethod: reliefMethod({ ...L, ras: L.ras + topUpGross }),
    _exactTotal: P.total,
  };
}

function analyse(input, R = E.DEFAULT_RATES) {
  E.assertSupported(R);
  const n = E.normalise(input, R);
  const L = n.layers;
  const before = column(n, R, 0);

  const T = R.taperThreshold;
  const fullEscapeLimit = T + R.annualAllowance;               // £160,000
  const ani = before.aniExact;
  const gross = before.grossIncome;

  let state;
  if (ani <= T) state = gross <= T ? 'A' : 'escaped';
  else if (ani <= R.additionalRateThreshold) state = 'B';
  else if (ani <= fullEscapeLimit) state = 'C';
  else state = 'D';

  const G = L.sacrifice + L.netPay + L.ras;                   // personal gross pension contributions
  const headroom = Math.max(0, Math.floor(R.annualAllowance - G - n.employer));
  const escapeFigure = Math.max(0, Math.ceil(ani - T));
  const inTrap = state === 'B' || state === 'C' || state === 'D';
  const topUpGross = inTrap ? Math.min(escapeFigure, headroom) : 0;
  const zeroHeadroom = inTrap && headroom === 0;
  const partial = inTrap && !zeroHeadroom && topUpGross < escapeFigure;

  const after = inTrap && topUpGross > 0 ? column(n, R, topUpGross) : null;

  let topUp = null;
  if (after) {
    const taxSaved = before.taxAndNI - after.taxAndNI;
    const net = after.paid.topUp;
    topUp = {
      gross: topUpGross, net,
      addedToPot: after.relief.addedToPot - before.relief.addedToPot,
      taxSaved,                                                // tax-difference method, whole position
      reallyCosts: net - taxSaved,
      reliefRate: (topUpGross - (net - taxSaved)) / topUpGross,
    };
  }

  const warnings = [];
  const relevantEarnings = Math.max(0, n.salary - L.sacrifice);
  if (L.netPay + L.ras > Math.max(relevantEarnings, 3600)) warnings.push('contributionsExceedRelevantEarnings');
  if (G + n.employer > R.annualAllowance) warnings.push('overAnnualAllowance');

  return {
    rates: { id: R.id, taxYear: R.taxYear, region: R.region },
    state,
    subState: zeroHeadroom ? 'zeroHeadroom' : partial ? 'partial' : null,
    toggle: state === 'A' || state === 'escaped' ? 'off' : zeroHeadroom ? 'disabled' : 'on',
    inTaperZone: ani > T && ani <= R.additionalRateThreshold,
    proximity: state === 'A' && T - gross <= PROXIMITY_WINDOW ? { distance: T - gross } : null,
    clearBy: state === 'escaped' ? r(T - ani) : null,
    escapeFigure: inTrap ? escapeFigure : 0,
    headroom, employer: r(n.employer),
    topUp,
    before, after,
    afterPersonalAllowanceRestored: after ? after.personalAllowance === R.personalAllowance : null,
    warnings,
  };
}

// Reconciliation: the three rows that must add up, per column.
function reconcile(col) {
  const c = col.contributionsGross;
  return {
    ani: col.ani === col.grossIncome - (c.sacrifice + c.netPay + c.reliefAtSource + c.topUp) - col.giftAidGross,
    incomeAfterTaxAndNI: col.incomeAfterTaxAndNI === col.grossIncome - col.incomeTax - col.ni,
    leftInPocket: col.leftInPocket === col.incomeAfterTaxAndNI
      - (col.paid.sacrifice + col.paid.netPay + col.paid.reliefAtSource + col.paid.giftAid + col.paid.topUp),
    aniWithinAPound: Math.abs(col.ani - col.aniExact) <= 1,
  };
}

module.exports = { analyse, reconcile, column };
