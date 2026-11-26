// HiddenWay rates tables. The engine reads whichever table it is given.
// Add a new tax year by adding a new table; do not edit an existing one.

const RATES_2026_27_ENWNI = Object.freeze({
  id: '2026-27-enwni',
  taxYear: '2026/27',
  region: 'England, Wales and Northern Ireland',
  source: 'Autumn Budget 2025 (26 November 2025)',
  thresholdsFrozenUntil: '2031-04-05',

  personalAllowance: 12570,
  taperThreshold: 100000,          // allowance falls £1 for every £2 of ANI above this
  basicRateLimit: 50270,           // personal allowance + £37,700 basic-rate band
  additionalRateThreshold: 125140,

  nonSavings: { basic: 0.20, higher: 0.40, additional: 0.45 },
  savings:    { basic: 0.20, higher: 0.40, additional: 0.45 },
  dividends:  { basic: 0.1075, higher: 0.3575, additional: 0.3935 },
  dividendAllowance: 500,
  personalSavingsAllowance: { basic: 1000, higher: 500, additional: 0 },

  // Rental profit. In 2026/27 it is taxed with salary as non-savings income.
  // From April 2027 it has its own rates: a later table sets taxedWith: 'own'
  // and fills in rates. The engine refuses a table it cannot yet compute.
  property: { taxedWith: 'nonSavings', rates: null },

  ni: {
    primaryThreshold: 12570, upperEarningsLimit: 50270, main: 0.08, upper: 0.02,
    class4Lower: 12570, class4Upper: 50270, class4Main: 0.06, class4UpperRate: 0.02,
  },

  annualAllowance: 60000,
  reliefAtSourceRate: 0.20,        // basic-rate relief the provider adds; net × 100/80 = gross
  giftAidRate: 0.20,               // charity reclaims basic rate; net × 100/80 = gross
});

module.exports = { RATES_2026_27_ENWNI, DEFAULT_RATES: RATES_2026_27_ENWNI };
