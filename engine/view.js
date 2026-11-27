// Step 5: the result object, shaped to the Figma results components
// (file L8TPXs6gFGf2u2TAxlZ9Fd, section "4 Results states").
//   ResultsHeadlineBlock variants: A, Already-escaped, B, C, D, D reduced headroom, D zero headroom
//   WhyBody variants: A, B, C, D, D reduced headroom, D zero headroom,
//     Already-escaped (both), Already-escaped pension only, Already-escaped donations only
//   ResultsSubBlock ("How it works"): hidden in D zero headroom and donations-only results
//   Claim callout: only when relief-at-source money exists
// Every figure here is read from analyse(); nothing is recomputed or rate-based.

const { analyse } = require('./analyse.js');

function bandVariant(a) {
  if (a.state === 'escaped') return 'Already-escaped';
  if (a.state === 'A') return 'A';
  // Zero headroom reads the same in every band: the allowance is used up.
  if (a.subState === 'zeroHeadroom') return 'D zero headroom';
  if (a.state === 'B' || a.state === 'C') return a.subState === 'partial' ? `${a.state} partial` : a.state;
  return a.headroom >= a._annualAllowance ? 'D' : 'D reduced headroom';
}

function breakdownColumn(col, R) {
  if (!col) return null;
  const pot = col.relief.addedToPot;
  const youPay = col.paid.sacrifice + col.paid.netPay + col.paid.reliefAtSource + col.paid.topUp;
  // Gift Aid's higher-rate relief is folded into the claim figure (decided 26 Nov):
  // it is claimed the same way, so it is not shown as a separate row.
  const toClaim = col.relief.toClaim + col.relief.giftAidToClaim;
  return {
    adjustedNetIncome: col.ani,
    personalAllowance: col.personalAllowance,
    personalAllowanceLost: R.personalAllowance - col.personalAllowance,
    incomeTax: col.incomeTax,
    nationalInsurance: col.ni,
    incomeAfterTaxAndNI: col.incomeAfterTaxAndNI,
    incomeAfterTaxAndNIMonthly: col.incomeAfterTaxAndNIMonthly,
    intoYourPension: col.pensionGross,
    youPayIn: youPay,
    providerAdds: pot,
    taxRelief: col.relief.payroll + pot + toClaim,
    reliefGoesIntoPension: pot > 0 ? pot : null,          // hide the "goes into your pension" clause at £0
    reliefToClaim: toClaim,
    reliefMethod: col.reliefMethod,                       // 'payroll' | 'ras' | 'mixed' | 'none'
    claimCallout: toClaim > 0 ? toClaim : null,           // any claimable relief, pension or Gift Aid
    leftInYourPocket: col.leftInPocket,
  };
}

function toView(input, R) {
  const { DEFAULT_RATES } = require('./rates.js');
  R = R || DEFAULT_RATES;
  const a = analyse(input, R);
  a._annualAllowance = R.annualAllowance;

  const L = a.before;
  const hasPension = L.pensionGross > 0;
  const hasDonations = L.giftAidGross > 0;
  const band = bandVariant(a);

  let why = band;
  // Partial C with nothing back has its own WhyBody variant (decided 27 Nov).
  if (band === 'C partial' && !(a.after && a.after.personalAllowance > L.personalAllowance)) why = 'C partial none back';
  if (band === 'Already-escaped') {
    why = hasPension && hasDonations ? 'Already-escaped (both)'
      : hasPension ? 'Already-escaped pension only' : 'Already-escaped donations only';
  }

  const donationsOnly = !hasPension && hasDonations;
  const t = a.topUp;

  return {
    variants: { resultsHeadlineBlock: band, whyBody: why },
    state: a.state,
    partial: a.subState === 'partial',
    toggle: a.toggle,
    headline: t ? { amount: t.gross, costsYou: t.reallyCosts } : null,
    limitLine: band.startsWith('D') || band.endsWith('partial'),
    why: {
      inTaperZone: a.inTaperZone,
      existingContributions: Math.round(L.pensionGross + a.employer),
      allowanceLeft: a.headroom,
      escapeFigure: a.escapeFigure,
      penceInThePound: t ? Math.round(t.reliefRate * 100) : null,   // tax-difference, not a fixed 45p or 60p
      // Partial B and C (decided 26 Nov): what the top-up buys, and what is still missing.
      allowanceBack: a.after ? a.after.personalAllowance - L.personalAllowance : null,
      allowanceComesBack: a.after ? a.after.personalAllowance > L.personalAllowance : null,
      escapeLeft: t ? Math.max(0, a.escapeFigure - t.gross) : null,
      rateIsMixed: t ? Math.abs(t.reliefRate - 0.45) > 0.005 && Math.abs(t.reliefRate - 0.6) > 0.005 : null,
      clearBy: a.clearBy,
      proximity: a.proximity,
    },
    howItWorks: (t && band !== 'D zero headroom' && !donationsOnly)
      ? { youPayInExtra: t.net, providerAdds: t.addedToPot, youClaim: t.taxSaved }
      : null,
    breakdown: { before: breakdownColumn(L, R), after: breakdownColumn(a.after, R) },
    warnings: a.warnings,
    rates: a.rates,
  };
}

module.exports = { toView };
