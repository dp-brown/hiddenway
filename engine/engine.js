// HiddenWay calculation engine — multi-contribution stack.
// Spec: "HiddenWay — Calculation Spec" (Notion), amended 26 November 2026.
//
// One tax position is computed for the whole stack. Reliefs are never summed
// per contribution: each layer's saving is the difference between successive
// cumulative positions, applied in the spec's order:
//   nothing → + salary sacrifice → + net pay → + relief at source → + Gift Aid
// so the layers telescope exactly to (tax and NI with nothing) − (tax and NI with everything).

const { DEFAULT_RATES } = require('./rates.js');

const METHODS = ['sacrifice', 'net_pay', 'relief_at_source'];

function assertSupported(R) {
  if (!R.property || R.property.taxedWith !== 'nonSavings') {
    throw new Error(`Rates table ${R.id}: rental taxed at its own rates is not implemented yet.`);
  }
}

const grossUp = (net, rate) => net / (1 - rate);   // 0.20 → × 100/80

// ── Primitives (arithmetic unchanged from the legacy engine) ──────────────

function getPA(ani, R) {
  if (ani <= R.taperThreshold) return R.personalAllowance;
  return Math.max(0, R.personalAllowance - Math.floor((ani - R.taperThreshold) / 2));
}

function class1NI(pay, R) {
  const n = R.ni;
  if (pay <= n.primaryThreshold) return 0;
  return Math.min(pay - n.primaryThreshold, n.upperEarningsLimit - n.primaryThreshold) * n.main
    + Math.max(0, pay - n.upperEarningsLimit) * n.upper;
}

function class4NI(profit, R) {
  const n = R.ni;
  if (profit <= n.class4Lower) return 0;
  return Math.min(profit - n.class4Lower, n.class4Upper - n.class4Lower) * n.class4Main
    + Math.max(0, profit - n.class4Upper) * n.class4UpperRate;
}

// ── Inputs ────────────────────────────────────────────────────────────────

// input: {
//   earningType: 'paye' | 'self',
//   salary,                       // gross salary, or profit if self-employed
//   dividends, savings, rental,   // optional, annual
//   contributions: [{ method, amount, unit: 'gbp' | 'pct' }],
//   employer: { amount, unit: 'gbp' | 'pct' },
//   giftAid,                      // net: what the person paid
// }
function normalise(input, R) {
  const earningType = input.earningType || 'paye';
  const salary = +input.salary || 0;
  const dividends = +input.dividends || 0;
  const savings = +input.savings || 0;
  const rental = +input.rental || 0;
  const errors = [];

  const layers = { sacrifice: 0, netPay: 0, ras: 0, rasNet: 0, giftAid: 0, giftAidNet: 0 };
  for (const c of input.contributions || []) {
    const amount = +c.amount || 0;
    const unit = c.unit || 'gbp';
    if (amount < 0) errors.push(`Negative contribution: ${amount}`);
    if (!METHODS.includes(c.method)) { errors.push(`Unknown method: ${c.method}`); continue; }
    if (c.method === 'relief_at_source') {
      if (unit !== 'gbp') errors.push('Relief at source is entered in £ only.');
      layers.rasNet += amount;
      continue;
    }
    if (earningType === 'self') errors.push(`${c.method} is not available to the self-employed.`);
    if (unit === 'pct' && amount > 100) errors.push(`A percentage above 100 (${amount}) looks like a pound amount.`);
    const gross = unit === 'pct' ? salary * amount / 100 : amount;   // a percentage is of gross salary
    if (c.method === 'sacrifice') layers.sacrifice += gross; else layers.netPay += gross;
  }
  layers.ras = grossUp(layers.rasNet, R.reliefAtSourceRate);
  layers.giftAidNet = +input.giftAid || 0;
  layers.giftAid = grossUp(layers.giftAidNet, R.giftAidRate);

  const emp = input.employer || { amount: 0 };
  if (emp.unit === 'pct' && +emp.amount > 100) errors.push(`An employer percentage above 100 (${emp.amount}) looks like a pound amount.`);
  const employer = (emp.unit === 'pct') ? salary * (+emp.amount || 0) / 100 : (+emp.amount || 0);

  if (layers.sacrifice + layers.netPay > salary) errors.push('Payroll contributions exceed salary.');
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }

  return { earningType, salary, dividends, savings, rental, employer, layers };
}

// ── One tax position ──────────────────────────────────────────────────────
// layer: { sacrifice, netPay, ras, giftAid } — gross amounts in force.
// Savings and dividend stacking is the legacy engine's, unchanged.
function taxPosition(ctx, layer, R) {
  const { salary, dividends, savings, rental, earningType } = ctx;
  const sacrifice = layer.sacrifice || 0, netPay = layer.netPay || 0;
  const bandExt = (layer.ras || 0) + (layer.giftAid || 0);

  const grossIncome = salary + dividends + savings + rental;
  const payrollPay = Math.max(0, salary - sacrifice - netPay);       // taxable pay after payroll methods
  const nonSavings = payrollPay + rental;                             // 2026/27: rental taxed with salary
  const taxableTotal = nonSavings + savings + dividends;
  const ani = Math.max(0, grossIncome - sacrifice - netPay - bandExt);
  const pa = getPA(ani, R);

  const BRB = R.basicRateLimit - R.personalAllowance + bandExt;      // fixed £37,700, extended
  const higherTop = R.additionalRateThreshold - pa + bandExt;

  // Non-savings
  const nsTaxable = Math.max(0, nonSavings - pa);
  const nsBasic = Math.min(nsTaxable, BRB);
  const nsHigher = Math.min(Math.max(0, nsTaxable - BRB), Math.max(0, higherTop - BRB));
  const nsAdditional = Math.max(0, nsTaxable - higherTop);
  const nonSavingsTax = nsBasic * R.nonSavings.basic + nsHigher * R.nonSavings.higher + nsAdditional * R.nonSavings.additional;

  // Savings (PSA set by total income)
  const remainingPA = Math.max(0, pa - Math.min(pa, nonSavings));
  const savingsAbovePA = Math.max(0, savings - remainingPA);
  const basicLeft = Math.max(0, BRB - nsTaxable);
  const higherLeft = Math.max(0, (higherTop - BRB) - Math.max(0, nsTaxable - BRB));
  const psaBand = taxableTotal <= R.basicRateLimit + bandExt ? 'basic'
    : taxableTotal <= R.additionalRateThreshold + bandExt ? 'higher' : 'additional';
  const savingsTaxable = Math.max(0, savingsAbovePA - R.personalSavingsAllowance[psaBand]);
  const sBasic = Math.min(savingsTaxable, basicLeft);
  const sHigher = Math.min(Math.max(0, savingsTaxable - basicLeft), higherLeft);
  const sAdditional = Math.max(0, savingsTaxable - basicLeft - higherLeft);
  const savingsTax = sBasic * R.savings.basic + sHigher * R.savings.higher + sAdditional * R.savings.additional;

  // Dividends
  const aboveBeforeDivs = Math.max(0, nonSavings + savings - pa);
  const dBasicRoom = Math.max(0, BRB - aboveBeforeDivs);
  const dHigherRoom = Math.max(0, higherTop - Math.max(BRB, aboveBeforeDivs));
  const divTaxable = Math.max(0, dividends - R.dividendAllowance);
  const dividendTax = Math.min(divTaxable, dBasicRoom) * R.dividends.basic
    + Math.min(Math.max(0, divTaxable - dBasicRoom), dHigherRoom) * R.dividends.higher
    + Math.max(0, divTaxable - dBasicRoom - dHigherRoom) * R.dividends.additional;

  const ni = earningType === 'self' ? class4NI(salary, R) : class1NI(Math.max(0, salary - sacrifice), R);
  const incomeTax = nonSavingsTax + savingsTax + dividendTax;

  return { grossIncome, ani, pa, nonSavingsTax, savingsTax, dividendTax, incomeTax, ni, total: incomeTax + ni };
}

// ── The stack ─────────────────────────────────────────────────────────────
// Returns the single position for the whole stack plus the layered relief.
function computeStack(n, R, extraRasGross = 0) {
  const L = n.layers;
  const ras = L.ras + extraRasGross;
  const P0 = taxPosition(n, {}, R);
  const P1 = taxPosition(n, { sacrifice: L.sacrifice }, R);
  const P2 = taxPosition(n, { sacrifice: L.sacrifice, netPay: L.netPay }, R);
  const P3 = taxPosition(n, { sacrifice: L.sacrifice, netPay: L.netPay, ras }, R);
  const P4 = taxPosition(n, { sacrifice: L.sacrifice, netPay: L.netPay, ras, giftAid: L.giftAid }, R);

  const relief = {
    sacrifice: P0.total - P1.total,                  // income tax and NI, in payroll
    sacrificeNI: P0.ni - P1.ni,
    netPay: P1.total - P2.total,                     // income tax, in payroll
    rasTopUp: ras * R.reliefAtSourceRate,            // basic rate added to the pot by the provider
    rasClaim: P2.total - P3.total,                   // reclaimable via self assessment (saRelief)
    giftAidClaim: P3.total - P4.total,               // reclaimable via self assessment
  };
  relief.payroll = relief.sacrifice + relief.netPay;
  relief.pensionTotal = relief.payroll + relief.rasTopUp + relief.rasClaim;
  relief.taxAndNISaved = P0.total - P4.total;        // = payroll + rasClaim + giftAidClaim, by construction

  return { position: P4, baseline: P0, relief, ras };
}

module.exports = { normalise, taxPosition, computeStack, getPA, class1NI, class4NI, grossUp, assertSupported, DEFAULT_RATES };
