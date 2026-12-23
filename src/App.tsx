// @ts-nocheck
import React, { useState, useMemo } from "react";
import {
  Target,
  PieChart,
  LayoutDashboard,
  Bell,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Briefcase,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RefreshCw,
  Languages,
  Sliders,
  Sparkles,
  FileCode2,
  ChevronRight,
  Info,
  Clock,
  Wallet,
  Car,
  Smartphone,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts";

// ============================================================================
// PURE ALLOCATION ENGINE (Mirrors backend/engine.py — Zero AI, Deterministic)
// ============================================================================
const SHORTFALL_ALERT_THRESHOLD = 0.02;
const GLIDE_PATH_LOCK_MONTHS = 6;

function calculateInflatedTarget(currentCost, inflationRate, horizonMonths) {
  const years = horizonMonths / 12;
  return Math.round(currentCost * Math.pow(1 + inflationRate, years));
}

function determineInitialSplit(horizonMonths, riskComfort, incomeStability) {
  let sav = 20;
  if (horizonMonths <= 6) {
    sav = 100;
  } else if (horizonMonths <= 12) {
    sav = riskComfort === "conservative" ? 60 : 40;
  } else if (horizonMonths <= 24) {
    sav = riskComfort === "conservative" ? 35 : 20;
  } else {
    sav = riskComfort === "conservative" ? 30 : 15;
  }
  if (incomeStability === "variable") {
    sav = Math.min(100, sav + 10);
  }
  return { savingsPct: sav, debtPct: 100 - sav };
}

function splitForRemainingMonths(remainingMonths, baseSplit) {
  if (remainingMonths <= 2) return { savingsPct: 100, debtPct: 0 };
  if (remainingMonths <= 4) {
    const sav = Math.max(baseSplit.savingsPct, 75);
    return { savingsPct: sav, debtPct: 100 - sav };
  }
  if (remainingMonths <= GLIDE_PATH_LOCK_MONTHS) {
    const sav = Math.max(baseSplit.savingsPct, 50);
    return { savingsPct: sav, debtPct: 100 - sav };
  }
  return baseSplit;
}

function fastProjected(goal, baseSplit, pauseSet) {
  let savBal = goal.currentSavings * (baseSplit.savingsPct / 100);
  let debtBal = goal.currentSavings * (baseSplit.debtPct / 100);
  let savAcc = 0;
  let debtAcc = 0;

  for (let m = 1; m <= goal.horizonMonths; m++) {
    const stepSplit = splitForRemainingMonths(
      goal.horizonMonths - m,
      baseSplit
    );
    const totalNow = savBal + debtBal;
    const desiredSav = totalNow * (stepSplit.savingsPct / 100);
    if (savBal < desiredSav) {
      const shift = desiredSav - savBal;
      debtBal = Math.max(0, debtBal - shift);
      savBal += shift;
    }
    const contrib = pauseSet.has(m) ? 0 : goal.monthlyContribution;
    savBal += contrib * (stepSplit.savingsPct / 100);
    debtBal += contrib * (stepSplit.debtPct / 100);

    savAcc += savBal * (goal.savingsRate / 12);
    debtAcc += debtBal * (goal.debtRate / 12);

    if (m % 12 === 0 || m === goal.horizonMonths) {
      savBal += savAcc;
      debtBal += debtAcc;
      savAcc = 0;
      debtAcc = 0;
    }
  }
  return savBal + debtBal;
}

function simulatePlan(goal, options = {}) {
  const {
    overrideSplit = null,
    pauseMonths = [],
    customTarget = null,
  } = options;
  const pauseSet = new Set(pauseMonths);
  const inflatedTarget =
    customTarget !== null
      ? Math.round(customTarget)
      : calculateInflatedTarget(
          goal.currentCost,
          goal.inflationRate,
          goal.horizonMonths
        );

  const baseSplit =
    overrideSplit ||
    determineInitialSplit(
      goal.horizonMonths,
      goal.riskComfort,
      goal.incomeStability
    );

  let savBal = goal.currentSavings * (baseSplit.savingsPct / 100);
  let debtBal = goal.currentSavings * (baseSplit.debtPct / 100);
  let savAcc = 0;
  let debtAcc = 0;

  const glidePath = [
    {
      month: 0,
      label: "M0",
      savings: Math.round(savBal),
      debt: Math.round(debtBal),
      corpus: Math.round(savBal + debtBal),
      target: Math.round(goal.currentCost),
      savingsPct: baseSplit.savingsPct,
      debtPct: baseSplit.debtPct,
    },
  ];

  for (let m = 1; m <= goal.horizonMonths; m++) {
    const remaining = goal.horizonMonths - m;
    const stepSplit = splitForRemainingMonths(remaining, baseSplit);

    const totalNow = savBal + debtBal;
    const desiredSav = totalNow * (stepSplit.savingsPct / 100);
    if (savBal < desiredSav) {
      const shift = desiredSav - savBal;
      debtBal = Math.max(0, debtBal - shift);
      savBal += shift;
    }

    const contrib = pauseSet.has(m) ? 0 : goal.monthlyContribution;
    savBal += contrib * (stepSplit.savingsPct / 100);
    debtBal += contrib * (stepSplit.debtPct / 100);

    savAcc += savBal * (goal.savingsRate / 12);
    debtAcc += debtBal * (goal.debtRate / 12);

    if (m % 12 === 0 || m === goal.horizonMonths) {
      savBal += savAcc;
      debtBal += debtAcc;
      savAcc = 0;
      debtAcc = 0;
    }

    const targetAtM =
      customTarget !== null
        ? Math.round(
            goal.currentCost +
              ((inflatedTarget - goal.currentCost) * m) / goal.horizonMonths
          )
        : Math.round(
            goal.currentCost * Math.pow(1 + goal.inflationRate, m / 12)
          );

    glidePath.push({
      month: m,
      label: `M${m}`,
      savings: Math.round(savBal + savAcc),
      debt: Math.round(debtBal + debtAcc),
      corpus: Math.round(savBal + debtBal + savAcc + debtAcc),
      target: targetAtM,
      savingsPct: stepSplit.savingsPct,
      debtPct: stepSplit.debtPct,
    });
  }

  const projectedCorpus = Math.round(savBal + debtBal);
  const shortfall = Math.max(0, inflatedTarget - projectedCorpus);
  const surplus = Math.max(0, projectedCorpus - inflatedTarget);
  const onTrack = shortfall <= inflatedTarget * SHORTFALL_ALERT_THRESHOLD;

  let requiredMonthlyTopup = 0;
  if (shortfall > 0) {
    let low = 0;
    let high = Math.max(
      inflatedTarget / Math.max(1, goal.horizonMonths),
      50000
    );
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      const proj = fastProjected(
        { ...goal, monthlyContribution: goal.monthlyContribution + mid },
        baseSplit,
        pauseSet
      );
      if (proj >= inflatedTarget) high = mid;
      else low = mid;
    }
    requiredMonthlyTopup = Math.ceil(high / 50) * 50;
  }

  let extraMonthsNeeded = 0;
  if (shortfall > 0) {
    for (let extra = 1; extra <= 24; extra++) {
      const testHorizon = goal.horizonMonths + extra;
      const newT = calculateInflatedTarget(
        goal.currentCost,
        goal.inflationRate,
        testHorizon
      );
      const proj = fastProjected(
        { ...goal, horizonMonths: testHorizon },
        baseSplit,
        pauseSet
      );
      if (proj >= newT) {
        extraMonthsNeeded = extra;
        break;
      }
    }
  }

  const blendedRate =
    (baseSplit.savingsPct / 100) * goal.savingsRate +
    (baseSplit.debtPct / 100) * goal.debtRate;

  return {
    inflatedTarget,
    projectedCorpus,
    shortfall,
    surplus,
    onTrack,
    initialSplit: baseSplit,
    blendedRate,
    requiredMonthlyTopup,
    extraMonthsNeeded,
    canReachWithoutEquity: shortfall === 0,
    glidePath,
  };
}

function buildEventRecommendation(goal, currentPlan, eventKey) {
  const id = `rec-${Date.now()}`;
  const createdAt = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (eventKey === "price_shock") {
    const remYears = Math.max(0, (goal.horizonMonths - 12) / 12);
    const newTarget = Math.round(
      goal.currentCost * 1.1 * Math.pow(1 + goal.inflationRate, remYears)
    );
    const updated = simulatePlan(goal, {
      overrideSplit: currentPlan.initialSplit,
      customTarget: newTarget,
    });
    const newSip = goal.monthlyContribution + updated.requiredMonthlyTopup;
    return {
      id,
      eventKey,
      eventType: "price_shock",
      triggerMonth: 12,
      severity: "action_required",
      status: "pending",
      createdAt,
      proposedSip: newSip,
      proposedSplit: updated.initialSplit,
      updatedTarget: newTarget,
      updatedRates: { savingsRate: goal.savingsRate, debtRate: goal.debtRate },
      metrics: {
        oldTarget: currentPlan.inflatedTarget,
        newTarget,
        shortfall: updated.shortfall,
        topup: updated.requiredMonthlyTopup,
        extraMonths: updated.extraMonthsNeeded,
      },
      explanation: {
        en: {
          headline: `${goal.goalName} price rose 10% in Year 1`,
          whatHappened: `Higher Year-1 inflation pushed your expected purchase price from ${fmtINR(
            currentPlan.inflatedTarget
          )} to ${fmtINR(newTarget)}.`,
          whyItMatters: `At ${fmtINR(
            goal.monthlyContribution
          )}/mo, you would fall short by ${fmtINR(
            updated.shortfall
          )} at Month ${goal.horizonMonths}.`,
          recommendedAction: `Step up monthly saving by ${fmtINR(
            updated.requiredMonthlyTopup
          )} to ${fmtINR(newSip)}/mo while keeping ${
            updated.initialSplit.savingsPct
          }% Savings / ${updated.initialSplit.debtPct}% Debt.`,
          tradeOffs: [
            `Option A: Add ${fmtINR(
              updated.requiredMonthlyTopup
            )}/mo to hit your exact ${
              goal.horizonMonths
            }-month deadline without equity risk.`,
            `Option B: Keep ${fmtINR(
              goal.monthlyContribution
            )}/mo and extend your goal by ~${Math.max(
              1,
              updated.extraMonthsNeeded
            )} months.`,
          ],
          consentPrompt:
            "Approve updating your simulated monthly plan to close the inflation gap?",
        },
        hi: {
          headline: `${goal.goalName} की कीमत पहले साल में 10% बढ़ी`,
          whatHappened: `ज़्यादा महंगाई के कारण आपका लक्ष्य ${fmtINR(
            currentPlan.inflatedTarget
          )} से बढ़कर ${fmtINR(newTarget)} हो गया है।`,
          whyItMatters: `${fmtINR(
            goal.monthlyContribution
          )}/माह के मौजूदा प्लान से ${goal.horizonMonths} महीने बाद ${fmtINR(
            updated.shortfall
          )} कम पड़ सकते हैं।`,
          recommendedAction: `मासिक बचत ${fmtINR(
            updated.requiredMonthlyTopup
          )} बढ़ाकर ${fmtINR(newSip)}/माह करें (${
            updated.initialSplit.savingsPct
          }% सेविंग्स / ${updated.initialSplit.debtPct}% डेट)।`,
          tradeOffs: [
            `विकल्प A: बिना इक्विटी जोखिम के समय पर लक्ष्य पाने के लिए ${fmtINR(
              updated.requiredMonthlyTopup
            )}/माह जोड़ें।`,
            `विकल्प B: ${fmtINR(
              goal.monthlyContribution
            )}/माह जारी रखें और समयसीमा ~${Math.max(
              1,
              updated.extraMonthsNeeded
            )} महीने आगे बढ़ाएँ।`,
          ],
          consentPrompt:
            "क्या आप महंगाई के अंतर को पाटने के लिए इस प्लान अपडेट की अनुमति देते हैं?",
        },
      },
    };
  }

  if (eventKey === "rate_cut") {
    const newDebtRate = Math.max(
      0.03,
      Number((goal.debtRate - 0.005).toFixed(4))
    );
    const newSavRate = Math.max(
      0.02,
      Number((goal.savingsRate - 0.0025).toFixed(4))
    );
    const updatedGoal = {
      ...goal,
      debtRate: newDebtRate,
      savingsRate: newSavRate,
    };
    const updated = simulatePlan(updatedGoal, {
      overrideSplit: currentPlan.initialSplit,
    });
    const newSip = goal.monthlyContribution + updated.requiredMonthlyTopup;
    const corpusDrop = Math.max(
      0,
      currentPlan.projectedCorpus - updated.projectedCorpus
    );

    return {
      id,
      eventKey,
      eventType: "rate_change",
      triggerMonth: 6,
      severity: updated.shortfall > 0 ? "warning" : "info",
      status: "pending",
      createdAt,
      proposedSip: newSip,
      proposedSplit: updated.initialSplit,
      updatedTarget: currentPlan.inflatedTarget,
      updatedRates: { savingsRate: newSavRate, debtRate: newDebtRate },
      metrics: {
        oldTarget: currentPlan.inflatedTarget,
        newTarget: updated.inflatedTarget,
        shortfall: updated.shortfall,
        topup: updated.requiredMonthlyTopup,
        corpusDrop,
        newDebtRatePct: (newDebtRate * 100).toFixed(2),
      },
      explanation: {
        en: {
          headline: "RBI cut repo rate by 50 bps at Month 6",
          whatHappened: `Expected Debt return moved from ${(
            goal.debtRate * 100
          ).toFixed(1)}% to ${(newDebtRate * 100).toFixed(
            1
          )}% p.a. (Savings to ${(newSavRate * 100).toFixed(2)}%).`,
          whyItMatters: `Projected maturity value dips by ${fmtINR(
            corpusDrop
          )}, leaving a total shortfall of ${fmtINR(updated.shortfall)}.`,
          recommendedAction:
            updated.requiredMonthlyTopup > 0
              ? `Adjust monthly SIP to ${fmtINR(newSip)}/mo (+${fmtINR(
                  updated.requiredMonthlyTopup
                )}) while staying in Savings & Debt.`
              : "Hold steady — your existing buffer absorbs the rate cut.",
          tradeOffs: [
            "Keeping Savings & Debt shields your bike fund from equity drawdowns near the deadline.",
            "Even a 50 bps RBI rate cut only needs a small monthly tweak rather than risky asset shifts.",
          ],
          consentPrompt:
            "Approve updating assumed rates and monthly contribution?",
        },
        hi: {
          headline: "छठे महीने में RBI ने रेपो रेट 0.50% घटाया",
          whatHappened: `डेट फंड का अनुमानित रिटर्न ${(
            goal.debtRate * 100
          ).toFixed(1)}% से घटकर ${(newDebtRate * 100).toFixed(
            1
          )}% सालाना हो गया है।`,
          whyItMatters: `अनुमानित राशि में ${fmtINR(
            corpusDrop
          )} की कमी आई है और कुल अंतर ${fmtINR(updated.shortfall)} हो गया है।`,
          recommendedAction:
            updated.requiredMonthlyTopup > 0
              ? `मासिक निवेश ${fmtINR(
                  updated.requiredMonthlyTopup
                )} बढ़ाकर ${fmtINR(newSip)}/माह करें।`
              : "अभी कोई बदलाव ज़रूरी नहीं — आपका प्लान सुरक्षित है।",
          tradeOffs: [
            "सेविंग्स और डेट में बने रहने से आपकी मूल पूंजी सुरक्षित रहती है।",
            "ब्याज दर घटने पर इक्विटी जोखिम लेने के बजाय छोटा सा टॉप-अप ज़्यादा सुरक्षित है।",
          ],
          consentPrompt:
            "क्या आप नई दरों और मासिक बचत अपडेट की अनुमति देते हैं?",
        },
      },
    };
  }

  if (eventKey === "income_raise") {
    const extraCapacity =
      Math.round((goal.monthlyIncome * 0.2 * 0.25) / 50) * 50;
    const newSip = goal.monthlyContribution + extraCapacity;
    const updated = simulatePlan(
      { ...goal, monthlyContribution: newSip },
      { overrideSplit: currentPlan.initialSplit }
    );
    return {
      id,
      eventKey,
      eventType: "income_change",
      triggerMonth: 12,
      severity: "info",
      status: "pending",
      createdAt,
      proposedSip: newSip,
      proposedSplit: updated.initialSplit,
      updatedTarget: currentPlan.inflatedTarget,
      updatedRates: { savingsRate: goal.savingsRate, debtRate: goal.debtRate },
      metrics: {
        oldTarget: currentPlan.inflatedTarget,
        newTarget: updated.inflatedTarget,
        shortfall: updated.shortfall,
        surplus: updated.surplus,
        topup: extraCapacity,
      },
      explanation: {
        en: {
          headline: "20% salary raise at Month 12 — accelerate safely",
          whatHappened: `Routing just 25% of your raise (+${fmtINR(
            extraCapacity
          )}/mo) boosts your goal SIP to ${fmtINR(newSip)}/mo.`,
          whyItMatters:
            updated.surplus > 0
              ? `You eliminate the shortfall completely and build a ${fmtINR(
                  updated.surplus
                )} safety cushion without equity risk.`
              : `You shrink your remaining gap down to ${fmtINR(
                  updated.shortfall
                )}.`,
          recommendedAction: `Step up monthly contribution to ${fmtINR(
            newSip
          )}/mo and keep ${updated.initialSplit.savingsPct}% Savings / ${
            updated.initialSplit.debtPct
          }% Debt.`,
          tradeOffs: [
            "You still keep 75% of your salary hike free for lifestyle or other goals.",
            "Reaching 100% funding early lets you lock funds into Savings sooner.",
          ],
          consentPrompt: "Approve stepping up your simulated monthly SIP?",
        },
        hi: {
          headline:
            "12वें महीने में 20% वेतन वृद्धि — लक्ष्य जल्दी सुरक्षित करें",
          whatHappened: `बढ़ी आय का सिर्फ 25% (+${fmtINR(
            extraCapacity
          )}/माह) जोड़ने से मासिक निवेश ${fmtINR(newSip)}/माह हो जाता है।`,
          whyItMatters:
            updated.surplus > 0
              ? `आपका पूरा अंतर खत्म हो जाता है और बिना इक्विटी जोखिम के ${fmtINR(
                  updated.surplus
                )} का अतिरिक्त बफर बनता है।`
              : `आपका बचा हुआ अंतर घटकर ${fmtINR(
                  updated.shortfall
                )} रह जाता है।`,
          recommendedAction: `मासिक बचत ${fmtINR(newSip)}/माह करें (${
            updated.initialSplit.savingsPct
          }% सेविंग्स / ${updated.initialSplit.debtPct}% डेट)।`,
          tradeOffs: [
            "आपकी बढ़ी सैलरी का 75% हिस्सा बाकी खर्चों के लिए खुला रहता है।",
            "लक्ष्य जल्दी पूरा होने पर पैसा पहले सेविंग्स में सुरक्षित किया जा सकता है।",
          ],
          consentPrompt: "क्या आप मासिक बचत बढ़ाने की अनुमति देते हैं?",
        },
      },
    };
  }

  // job_loss (2 months pause at Month 12)
  const saferSplit = {
    savingsPct: Math.min(100, currentPlan.initialSplit.savingsPct + 15),
    debtPct: Math.max(0, currentPlan.initialSplit.debtPct - 15),
  };
  const updated = simulatePlan(goal, {
    overrideSplit: saferSplit,
    pauseMonths: [12, 13],
  });
  const newSip = goal.monthlyContribution + updated.requiredMonthlyTopup;
  return {
    id,
    eventKey: "job_loss",
    eventType: "income_change",
    triggerMonth: 12,
    severity: "action_required",
    status: "pending",
    createdAt,
    proposedSip: newSip,
    proposedSplit: saferSplit,
    updatedTarget: currentPlan.inflatedTarget,
    updatedRates: { savingsRate: goal.savingsRate, debtRate: goal.debtRate },
    metrics: {
      oldTarget: currentPlan.inflatedTarget,
      newTarget: updated.inflatedTarget,
      shortfall: updated.shortfall,
      topup: updated.requiredMonthlyTopup,
      extraMonths: updated.extraMonthsNeeded,
    },
    explanation: {
      en: {
        headline: "2-month income pause at Month 12 — protect liquidity",
        whatHappened:
          "Pausing SIPs for Months 12–13 keeps your emergency cash intact while keeping your goal alive.",
        whyItMatters: `Two paused months plus a safer liquidity mix leave a ${fmtINR(
          updated.shortfall
        )} gap at Month ${goal.horizonMonths}.`,
        recommendedAction: `Shift to ${saferSplit.savingsPct}% Savings / ${
          saferSplit.debtPct
        }% Debt for liquidity, then resume at ${fmtINR(
          newSip
        )}/mo (or extend by ${Math.max(1, updated.extraMonthsNeeded)} months).`,
        tradeOffs: [
          "Higher Savings share gives instant zero-penalty access if you need cash.",
          "Extending the deadline by a few months avoids stressing your post-recovery budget.",
        ],
        consentPrompt:
          "Approve shifting to a safer Savings buffer and updating your recovery plan?",
      },
      hi: {
        headline: "12वें महीने में 2 महीने का आय ब्रेक — नकदी सुरक्षित रखें",
        whatHappened:
          "महीना 12–13 में SIP रोकने से आपका आपातकालीन फंड बचा रहता है और लक्ष्य भी जारी रहता है।",
        whyItMatters: `2 महीने के ब्रेक के कारण अंत में ${fmtINR(
          updated.shortfall
        )} का अंतर आ सकता है।`,
        recommendedAction: `तुरंत नकदी के लिए ${
          saferSplit.savingsPct
        }% सेविंग्स / ${saferSplit.debtPct}% डेट करें और बाद में ${fmtINR(
          newSip
        )}/माह से रिकवर करें।`,
        tradeOffs: [
          "ज़्यादा सेविंग्स हिस्सा ज़रूरत पड़ने पर बिना पेनल्टी तुरंत उपलब्ध रहता है।",
          "चाहें तो समयसीमा ~${Math.max(1, updated.extraMonthsNeeded)} महीने बढ़ाकर मासिक बोझ कम रख सकते हैं।",
        ],
        consentPrompt:
          "क्या आप सुरक्षित सेविंग्स बफर और रिकवरी प्लान की अनुमति देते हैं?",
      },
    },
  };
}

function fmtINR(num) {
  if (num === undefined || num === null || Number.isNaN(num)) return "₹0";
  return "₹" + Math.round(num).toLocaleString("en-IN");
}

// ============================================================================
// TRANSLATIONS (English & Hindi)
// ============================================================================
const COPY = {
  en: {
    appTitle: "Groww GoalPilot",
    mvpBadge: "SIMULATED MVP · SAVINGS & DEBT",
    nav: {
      goal: "Goal",
      plan: "Plan",
      dashboard: "Dashboard",
      alert: "Alerts",
      approval: "Approve",
    },
    presetsLabel: "Quick Presets",
    aaravPreset: "Aarav · Bike (PMx Sample)",
    riyaPreset: "Riya · Camera (Context)",
    goalTitle: "Set Your Single Goal",
    goalSub:
      "MVP scope: 1 active goal, Savings (3%) & Debt (7%) only, zero real transactions.",
    fields: {
      goalName: "Goal Name",
      currentCost: "Current Cost (₹)",
      horizon: "Time Horizon (Months)",
      currentSavings: "Saved So Far (₹)",
      monthlySip: "Monthly Contribution (₹)",
      monthlyIncome: "Monthly Income (₹)",
      inflation: "Expected Annual Price Rise (%)",
      incomeStability: "Income Stability",
      riskComfort: "Risk Comfort",
    },
    stable: "Stable Salary",
    variable: "Variable / Incentives",
    conservative: "Conservative",
    balanced: "Balanced",
    generateBtn: "Generate Deterministic Plan",
    planTitle: "Your Goal-First Plan",
    inflatedTarget: "Inflation-Adjusted Target",
    projectedCorpus: "Projected Corpus",
    shortfallLabel: "Projected Shortfall",
    surplusLabel: "Projected Cushion",
    noEquityTitle: "Can you reach this without equity risk?",
    noEquityYes: "Yes — 100% achievable with Savings & Debt alone.",
    noEquityNo: "Not at the current SIP — top up by",
    orExtend: "or extend by",
    months: "months",
    allocationSplit: "Initial Asset Split (Savings vs Debt)",
    savingsLbl: "Savings Account (3% p.a.)",
    debtLbl: "Debt Mutual Fund (7% p.a.)",
    glideNote:
      "Auto Glide Path: Final 6 months progressively lock 50% → 75% → 100% into Savings to eliminate exit risk.",
    chartTitle: "24-Month Accumulation vs Inflated Target",
    activateBtn: "Activate Simulated Plan",
    dashTitle: "Goal Dashboard",
    planVersion: "Active Plan",
    holdingsTitle: "Simulated Holdings (No Real Money)",
    monitorBtn: "Run Daily Monitor",
    simEventsTitle: "Simulate Real-World Events",
    simEventsSub:
      "Test how the pure Python engine + AI explanation layer reacts to shocks.",
    evPrice: "Price Shock (+10% Yr 1)",
    evRate: "RBI Rate Cut (-50 bps)",
    evRaise: "Income Raise (+20%)",
    evLoss: "Job Loss (2 Mo Pause)",
    ledgerTitle: "Plan Versions & Consent Ledger",
    alertTitle: "Alerts & AI Reasoning",
    noAlerts:
      "No active alerts yet. Trigger a simulated event or run the Daily Monitor from the Dashboard.",
    whatHappened: "What happened",
    whyItMatters: "Why it matters",
    aiRecommendation: "Engine-backed recommendation",
    tradeOffs: "Trade-offs to weigh",
    reviewApproveBtn: "Review & Give Consent",
    approvalTitle: "Explicit Consent & Approval",
    noPending:
      "No pending recommendation awaiting approval. Trigger an event on Dashboard to test the approval flow.",
    currentPlanCol: "Current Plan",
    proposedPlanCol: "Proposed Plan",
    monthlySipRow: "Monthly SIP",
    splitRow: "Savings / Debt",
    targetRow: "Target Cost",
    consentCheck:
      "I understand this is simulated educational guidance (not SEBI-registered investment advice) and explicitly approve updating my simulated plan.",
    notePlaceholder:
      'Optional note for consent ledger (e.g., "Will start top-up next salary")',
    approveBtn: "Approve & Apply Plan",
    rejectBtn: "Keep Current Plan",
    disclaimer:
      "SEBI-aligned design: AI explains deterministic engine math and never moves money without explicit user consent.",
    archBtn: "Architecture & API",
  },
  hi: {
    appTitle: "Groww GoalPilot",
    mvpBadge: "सिम्युलेटेड MVP · सेविंग्स और डेट",
    nav: {
      goal: "लक्ष्य",
      plan: "प्लान",
      dashboard: "डैशबोर्ड",
      alert: "अलर्ट",
      approval: "अनुमति",
    },
    presetsLabel: "त्वरित उदाहरण",
    aaravPreset: "आरव · बाइक (PMx सैंपल)",
    riyaPreset: "रिया · कैमरा (उदाहरण)",
    goalTitle: "अपना एक लक्ष्य तय करें",
    goalSub:
      "MVP दायरा: 1 सक्रिय लक्ष्य, केवल सेविंग्स (3%) और डेट (7%), कोई वास्तविक लेनदेन नहीं।",
    fields: {
      goalName: "लक्ष्य का नाम",
      currentCost: "आज की कीमत (₹)",
      horizon: "समयसीमा (महीने)",
      currentSavings: "मौजूदा बचत (₹)",
      monthlySip: "मासिक योगदान (₹)",
      monthlyIncome: "मासिक आय (₹)",
      inflation: "सालाना महंगाई दर (%)",
      incomeStability: "आय की स्थिरता",
      riskComfort: "जोखिम सहजता",
    },
    stable: "स्थिर वेतन",
    variable: "अस्थिर / कमीशन",
    conservative: "सुरक्षित",
    balanced: "संतुलित",
    generateBtn: "प्लान तैयार करें",
    planTitle: "आपका गोल-फर्स्ट प्लान",
    inflatedTarget: "महंगाई के बाद लक्ष्य",
    projectedCorpus: "अनुमानित राशि",
    shortfallLabel: "अनुमानित कमी",
    surplusLabel: "अतिरिक्त बफर",
    noEquityTitle: "क्या बिना इक्विटी जोखिम के लक्ष्य पूरा होगा?",
    noEquityYes: "हाँ — केवल सेविंग्स और डेट से 100% संभव है।",
    noEquityNo: "मौजूदा SIP से नहीं — मासिक बचत बढ़ाएँ",
    orExtend: "या समयसीमा बढ़ाएँ",
    months: "महीने",
    allocationSplit: "शुरुआती एसेट विभाजन (सेविंग्स बनाम डेट)",
    savingsLbl: "सेविंग्स अकाउंट (3% सालाना)",
    debtLbl: "डेट म्यूचुअल फंड (7% सालाना)",
    glideNote:
      "ऑटो ग्लाइड पाथ: अंतिम 6 महीनों में पूंजी धीरे-धीरे 50% → 75% → 100% सेविंग्स में सुरक्षित होती है।",
    chartTitle: "अनुमानित बचत बनाम महंगाई-समायोजित लक्ष्य",
    activateBtn: "सिम्युलेटेड प्लान सक्रिय करें",
    dashTitle: "लक्ष्य डैशबोर्ड",
    planVersion: "सक्रिय प्लान",
    holdingsTitle: "सिम्युलेटेड होल्डिंग्स (कोई असली पैसा नहीं)",
    monitorBtn: "डेली मॉनिटर चलाएँ",
    simEventsTitle: "वास्तविक घटनाएँ सिम्युलेट करें",
    simEventsSub:
      "देखें कि प्योर पाइथन इंजन और AI लेयर बदलावों पर कैसे प्रतिक्रिया देते हैं।",
    evPrice: "कीमत बढ़ी (+10% वर्ष 1)",
    evRate: "RBI रेट कट (-0.50%)",
    evRaise: "वेतन वृद्धि (+20%)",
    evLoss: "जॉब ब्रेक (2 माह)",
    ledgerTitle: "प्लान वर्ज़न और अनुमति लॉग",
    alertTitle: "अलर्ट और AI व्याख्या",
    noAlerts:
      "अभी कोई अलर्ट नहीं है। डैशबोर्ड से कोई घटना सिम्युलेट करें या डेली मॉनिटर चलाएँ।",
    whatHappened: "क्या हुआ",
    whyItMatters: "यह क्यों महत्वपूर्ण है",
    aiRecommendation: "इंजन आधारित सुझाव",
    tradeOffs: "तुलना और विकल्प",
    reviewApproveBtn: "समीक्षा करें और अनुमति दें",
    approvalTitle: "स्पष्ट सहमति और अनुमति",
    noPending:
      "अनुमति के लिए कोई लंबित सुझाव नहीं है। डैशबोर्ड से एक घटना सिम्युलेट करें।",
    currentPlanCol: "मौजूदा प्लान",
    proposedPlanCol: "प्रस्तावित प्लान",
    monthlySipRow: "मासिक SIP",
    splitRow: "सेविंग्स / डेट",
    targetRow: "लक्ष्य राशि",
    consentCheck:
      "मैं समझता/समझती हूँ कि यह केवल शैक्षिक सिमुलेशन है (SEBI निवेश सलाह नहीं) और मैं इस प्लान अपडेट की अनुमति देता/देती हूँ।",
    notePlaceholder: 'वैकल्पिक नोट (जैसे "अगली सैलरी से शुरू करूँगा")',
    approveBtn: "अनुमति दें और लागू करें",
    rejectBtn: "मौजूदा प्लान रखें",
    disclaimer:
      "SEBI-अनुरूप डिज़ाइन: AI केवल इंजन के गणित को समझाता है और आपकी सहमति के बिना कोई बदलाव नहीं करता।",
    archBtn: "आर्किटेक्चर और API",
  },
};

const AARAV_PRESET = {
  goalName: "Bike Purchase",
  currentCost: 120000,
  horizonMonths: 24,
  currentSavings: 40000,
  monthlyContribution: 3000,
  monthlyIncome: 35000,
  inflationRate: 0.05,
  savingsRate: 0.03,
  debtRate: 0.07,
  incomeStability: "stable",
  riskComfort: "balanced",
};

const PRESET_CATEGORIES = [
  {
    id: "automobile",
    labelEn: "Automobile",
    labelHi: "ऑटोमोबाइल",
    items: [
      {
        id: "bike",
        tagEn: "Bike (Aarav · PMx)",
        tagHi: "बाइक (आरव · PMx)",
        data: AARAV_PRESET,
      },
      {
        id: "car",
        tagEn: "Car Down Payment",
        tagHi: "कार डाउन पेमेंट",
        data: {
          goalName: "Car Down Payment",
          currentCost: 250000,
          horizonMonths: 36,
          currentSavings: 50000,
          monthlyContribution: 5500,
          monthlyIncome: 55000,
          inflationRate: 0.05,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "balanced",
        },
      },
    ],
  },
  {
    id: "electronics",
    labelEn: "Electronics",
    labelHi: "इलेक्ट्रॉनिक्स",
    items: [
      {
        id: "camera",
        tagEn: "Camera (Riya)",
        tagHi: "कैमरा (रिया)",
        data: {
          goalName: "Camera for Side Business",
          currentCost: 80000,
          horizonMonths: 24,
          currentSavings: 60000,
          monthlyContribution: 1200,
          monthlyIncome: 32000,
          inflationRate: 0.05,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "conservative",
        },
      },
      {
        id: "laptop",
        tagEn: "Laptop",
        tagHi: "लैपटॉप",
        data: {
          goalName: "Laptop Upgrade",
          currentCost: 75000,
          horizonMonths: 12,
          currentSavings: 20000,
          monthlyContribution: 4500,
          monthlyIncome: 40000,
          inflationRate: 0.04,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "balanced",
        },
      },
      {
        id: "phone",
        tagEn: "Smartphone",
        tagHi: "स्मार्टफोन",
        data: {
          goalName: "Smartphone",
          currentCost: 50000,
          horizonMonths: 10,
          currentSavings: 10000,
          monthlyContribution: 4000,
          monthlyIncome: 35000,
          inflationRate: 0.04,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "conservative",
        },
      },
    ],
  },
  {
    id: "life",
    labelEn: "Life & Career",
    labelHi: "जीवन और करियर",
    items: [
      {
        id: "course",
        tagEn: "Certification Course",
        tagHi: "सर्टिफिकेशन कोर्स",
        data: {
          goalName: "Certification Course",
          currentCost: 45000,
          horizonMonths: 9,
          currentSavings: 10000,
          monthlyContribution: 4000,
          monthlyIncome: 35000,
          inflationRate: 0.06,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "conservative",
        },
      },
      {
        id: "trip",
        tagEn: "Travel / Trip",
        tagHi: "ट्रैवल / ट्रिप",
        data: {
          goalName: "Vacation Trip",
          currentCost: 60000,
          horizonMonths: 12,
          currentSavings: 15000,
          monthlyContribution: 3800,
          monthlyIncome: 38000,
          inflationRate: 0.06,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "balanced",
        },
      },
      {
        id: "flat",
        tagEn: "Flat Deposit",
        tagHi: "फ्लैट डिपॉजिट",
        data: {
          goalName: "Rented Flat Deposit",
          currentCost: 90000,
          horizonMonths: 18,
          currentSavings: 25000,
          monthlyContribution: 3500,
          monthlyIncome: 40000,
          inflationRate: 0.05,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "conservative",
        },
      },
      {
        id: "wedding",
        tagEn: "Sibling Wedding",
        tagHi: "शादी में योगदान",
        data: {
          goalName: "Sibling Wedding Share",
          currentCost: 150000,
          horizonMonths: 30,
          currentSavings: 30000,
          monthlyContribution: 3800,
          monthlyIncome: 42000,
          inflationRate: 0.06,
          savingsRate: 0.03,
          debtRate: 0.07,
          incomeStability: "stable",
          riskComfort: "balanced",
        },
      },
    ],
  },
];

export default function App() {
  const [lang, setLang] = useState("en");
  const [screen, setScreen] = useState("plan"); // goal | plan | dashboard | alert | approval
  const [goal, setGoal] = useState(AARAV_PRESET);
  const [presetCategory, setPresetCategory] = useState("automobile");
  const [customTarget, setCustomTarget] = useState(null);
  const [activeSplitOverride, setActiveSplitOverride] = useState(null);
  const [planVersions, setPlanVersions] = useState([
    {
      version: 1,
      savingsPct: 20,
      debtPct: 80,
      monthlySip: 3000,
      target: 132300,
      note: "Initial deterministic plan (Aarav baseline)",
      timestamp: "Initial",
    },
  ]);
  const [recommendations, setRecommendations] = useState([]);
  const [selectedRecId, setSelectedRecId] = useState(null);
  const [consents, setConsents] = useState([]);
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentNote, setConsentNote] = useState("");
  const [toast, setToast] = useState(null);
  const [showArchModal, setShowArchModal] = useState(false);
  const [apiLogs, setApiLogs] = useState([
    {
      method: "POST",
      path: "/goals",
      status: 201,
      detail: "Created 1 active goal: Bike Purchase (24m)",
    },
    {
      method: "POST",
      path: "/goals/{id}/plan",
      status: 200,
      detail: "Engine v1: 20% Savings / 80% Debt",
    },
  ]);

  const t = COPY[lang];

  const plan = useMemo(
    () =>
      simulatePlan(goal, {
        overrideSplit: activeSplitOverride,
        customTarget,
      }),
    [goal, activeSplitOverride, customTarget]
  );

  const pendingRecs = recommendations.filter((r) => r.status === "pending");
  const activeRec =
    recommendations.find((r) => r.id === selectedRecId) ||
    pendingRecs[0] ||
    recommendations[0] ||
    null;

  function triggerToast(message, tone = "emerald") {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 3500);
  }

  function pushLog(method, path, status, detail) {
    setApiLogs((prev) => [
      { method, path, status, detail },
      ...prev.slice(0, 14),
    ]);
  }

  function handlePreset(preset) {
    setGoal(preset);
    setCustomTarget(null);
    setActiveSplitOverride(null);
    const fresh = simulatePlan(preset);
    setPlanVersions([
      {
        version: 1,
        savingsPct: fresh.initialSplit.savingsPct,
        debtPct: fresh.initialSplit.debtPct,
        monthlySip: preset.monthlyContribution,
        target: fresh.inflatedTarget,
        note: `Loaded preset: ${preset.goalName}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
    setRecommendations([]);
    setSelectedRecId(null);
    pushLog(
      "POST",
      "/goals",
      201,
      `Replaced active goal with ${preset.goalName}`
    );
    triggerToast(
      lang === "en"
        ? `Loaded ${preset.goalName}`
        : `${preset.goalName} लोड किया गया`
    );
  }

  function handleGeneratePlan(e) {
    e.preventDefault();
    setCustomTarget(null);
    setActiveSplitOverride(null);
    const fresh = simulatePlan(goal);
    setPlanVersions([
      {
        version: 1,
        savingsPct: fresh.initialSplit.savingsPct,
        debtPct: fresh.initialSplit.debtPct,
        monthlySip: goal.monthlyContribution,
        target: fresh.inflatedTarget,
        note: "Generated from Goal Entry",
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
    pushLog(
      "POST",
      "/goals/{id}/plan",
      200,
      `Split ${fresh.initialSplit.savingsPct}/${
        fresh.initialSplit.debtPct
      }, Shortfall ${fmtINR(fresh.shortfall)}`
    );
    setScreen("plan");
  }

  function handleActivatePlan() {
    pushLog(
      "GET",
      "/goals/{id}/dashboard",
      200,
      "Simulated holdings initialized"
    );
    triggerToast(
      lang === "en"
        ? "Simulated plan active on Dashboard"
        : "सिम्युलेटेड प्लान डैशबोर्ड पर सक्रिय"
    );
    setScreen("dashboard");
  }

  function handleSimulateEvent(eventKey) {
    const rec = buildEventRecommendation(goal, plan, eventKey);
    setRecommendations((prev) => [rec, ...prev]);
    setSelectedRecId(rec.id);
    setConsentChecked(false);
    setConsentNote("");
    pushLog(
      "POST",
      "/goals/{id}/events",
      200,
      `Event=${rec.eventType} -> Alert created (${rec.severity})`
    );
    triggerToast(
      lang === "en"
        ? "Event simulated — Alert generated!"
        : "घटना सिम्युलेट हुई — नया अलर्ट तैयार!",
      "amber"
    );
    setScreen("alert");
  }

  function handleRunMonitor() {
    if (plan.shortfall > plan.inflatedTarget * SHORTFALL_ALERT_THRESHOLD) {
      const rec = {
        id: `rec-mon-${Date.now()}`,
        eventKey: "daily_monitor",
        eventType: "daily_monitor",
        triggerMonth: 1,
        severity: "action_required",
        status: "pending",
        createdAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        proposedSip: goal.monthlyContribution + plan.requiredMonthlyTopup,
        proposedSplit: plan.initialSplit,
        updatedTarget: plan.inflatedTarget,
        updatedRates: {
          savingsRate: goal.savingsRate,
          debtRate: goal.debtRate,
        },
        metrics: {
          oldTarget: plan.inflatedTarget,
          newTarget: plan.inflatedTarget,
          shortfall: plan.shortfall,
          topup: plan.requiredMonthlyTopup,
          extraMonths: plan.extraMonthsNeeded,
        },
        explanation: {
          en: {
            headline: `Daily Monitor: ${fmtINR(
              plan.shortfall
            )} funding gap detected`,
            whatHappened: `With Savings (3%) and Debt (7%) only, ${fmtINR(
              goal.currentSavings
            )} saved + ${fmtINR(goal.monthlyContribution)}/mo reaches ${fmtINR(
              plan.projectedCorpus
            )} vs ${fmtINR(plan.inflatedTarget)}.`,
            whyItMatters:
              "Closing this gap early avoids taking risky equity bets or missing your purchase date.",
            recommendedAction: `Top up monthly saving by ${fmtINR(
              plan.requiredMonthlyTopup
            )} to ${fmtINR(
              goal.monthlyContribution + plan.requiredMonthlyTopup
            )}/mo.`,
            tradeOffs: [
              `Option A: Add ${fmtINR(
                plan.requiredMonthlyTopup
              )}/mo to reach 100% without equity risk.`,
              `Option B: Keep ${fmtINR(
                goal.monthlyContribution
              )}/mo and add ~${Math.max(1, plan.extraMonthsNeeded)} months.`,
            ],
            consentPrompt:
              "Approve stepping up your monthly SIP to close the baseline gap?",
          },
          hi: {
            headline: `डेली मॉनिटर: ${fmtINR(
              plan.shortfall
            )} का लक्ष्य अंतर मिला`,
            whatHappened: `केवल सेविंग्स (3%) और डेट (7%) के साथ आपकी बचत ${fmtINR(
              plan.projectedCorpus
            )} तक पहुँचती है, जबकि लक्ष्य ${fmtINR(plan.inflatedTarget)} है।`,
            whyItMatters:
              "समय रहते यह अंतर पाटने से आपको इक्विटी जोखिम लेने या तारीख टालने की ज़रूरत नहीं पड़ेगी।",
            recommendedAction: `मासिक बचत ${fmtINR(
              plan.requiredMonthlyTopup
            )} बढ़ाकर ${fmtINR(
              goal.monthlyContribution + plan.requiredMonthlyTopup
            )}/माह करें।`,
            tradeOffs: [
              `विकल्प A: बिना इक्विटी जोखिम के समय पर लक्ष्य पाने हेतु ${fmtINR(
                plan.requiredMonthlyTopup
              )}/माह जोड़ें।`,
              `विकल्प B: ${fmtINR(
                goal.monthlyContribution
              )}/माह रखें और ~${Math.max(
                1,
                plan.extraMonthsNeeded
              )} महीने बढ़ाएँ।`,
            ],
            consentPrompt:
              "क्या आप इस अंतर को पाटने के लिए मासिक बचत बढ़ाने की अनुमति देते हैं?",
          },
        },
      };
      setRecommendations((prev) => [rec, ...prev]);
      setSelectedRecId(rec.id);
      setConsentChecked(false);
      pushLog(
        "CRON",
        "monitor.run_daily_monitor()",
        200,
        `Trigger fired: shortfall=${fmtINR(plan.shortfall)}`
      );
      triggerToast(
        lang === "en"
          ? "Daily Monitor flagged a shortfall alert!"
          : "डेली मॉनिटर ने कमी का अलर्ट जारी किया!",
        "amber"
      );
      setScreen("alert");
    } else {
      pushLog(
        "CRON",
        "monitor.run_daily_monitor()",
        200,
        "0 alerts fired — Goal is on track"
      );
      triggerToast(
        lang === "en"
          ? "Daily Monitor: Goal is 100% on track!"
          : "डेली मॉनिटर: आपका लक्ष्य पूरी तरह ट्रैक पर है!"
      );
    }
  }

  function handleDecision(decision) {
    if (!activeRec || activeRec.status !== "pending") return;
    if (decision === "approved" && !consentChecked) {
      triggerToast(
        lang === "en"
          ? "Please tick the explicit consent box first."
          : "कृपया पहले स्पष्ट सहमति बॉक्स पर टिक करें।",
        "rose"
      );
      return;
    }

    setRecommendations((prev) =>
      prev.map((r) => (r.id === activeRec.id ? { ...r, status: decision } : r))
    );

    const ts = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    setConsents((prev) => [
      {
        id: `c-${Date.now()}`,
        recHeadline: activeRec.explanation[lang].headline,
        decision,
        note:
          consentNote.trim() ||
          (decision === "approved"
            ? "User approved update"
            : "User kept existing plan"),
        timestamp: ts,
      },
      ...prev,
    ]);

    if (decision === "approved") {
      setGoal((g) => ({
        ...g,
        monthlyContribution: activeRec.proposedSip,
        savingsRate: activeRec.updatedRates.savingsRate,
        debtRate: activeRec.updatedRates.debtRate,
      }));
      setActiveSplitOverride(activeRec.proposedSplit);
      if (activeRec.updatedTarget !== plan.inflatedTarget) {
        setCustomTarget(activeRec.updatedTarget);
      }
      setPlanVersions((prev) => [
        {
          version: prev.length + 1,
          savingsPct: activeRec.proposedSplit.savingsPct,
          debtPct: activeRec.proposedSplit.debtPct,
          monthlySip: activeRec.proposedSip,
          target: activeRec.updatedTarget,
          note: activeRec.explanation.en.headline,
          timestamp: ts,
        },
        ...prev,
      ]);
      pushLog(
        "POST",
        "/recommendations/{id}/decision",
        200,
        `Approved -> Plan v${planVersions.length + 1} saved`
      );
      triggerToast(
        lang === "en"
          ? "Consent recorded & Plan updated!"
          : "अनुमति दर्ज की गई और प्लान अपडेट हुआ!"
      );
    } else {
      pushLog(
        "POST",
        "/recommendations/{id}/decision",
        200,
        "Rejected -> Current plan preserved"
      );
      triggerToast(
        lang === "en"
          ? "Current plan preserved."
          : "मौजूदा प्लान सुरक्षित रखा गया।",
        "slate"
      );
    }

    setConsentChecked(false);
    setConsentNote("");
    setScreen("dashboard");
  }

  const savingsHolding = Math.round(
    goal.currentSavings * (plan.initialSplit.savingsPct / 100)
  );
  const debtHolding = Math.round(
    goal.currentSavings * (plan.initialSplit.debtPct / 100)
  );
  const fundedPct = Math.min(
    100,
    Math.round((plan.projectedCorpus / Math.max(1, plan.inflatedTarget)) * 100)
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans flex flex-col items-center py-0 sm:py-6 px-0 sm:px-4">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full shadow-lg text-sm font-medium text-white flex items-center gap-2 transition-all ${
            toast.tone === "amber"
              ? "bg-amber-600"
              : toast.tone === "rose"
              ? "bg-rose-600"
              : toast.tone === "slate"
              ? "bg-slate-700"
              : "bg-emerald-600"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.message}</span>
        </div>
      )}

      {/* Mobile-First App Shell */}
      <div className="w-full max-w-md bg-white sm:rounded-3xl sm:shadow-xl sm:border sm:border-slate-200 flex flex-col min-h-screen sm:min-h-[780px] overflow-hidden relative">
        {/* Top App Bar */}
        <header className="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-400 flex items-center justify-center text-slate-950 font-bold shadow-sm">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm leading-tight tracking-tight">
                {t.appTitle}
              </div>
              <div className="text-[10px] text-emerald-300 font-medium tracking-wide">
                {t.mvpBadge}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowArchModal(true)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title={t.archBtn}
            >
              <FileCode2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === "en" ? "hi" : "en")}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 text-xs font-semibold transition"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === "en" ? "हिंदी" : "EN"}
            </button>
          </div>
        </header>

        {/* Main Scrollable Screen Body */}
        <main className="flex-1 overflow-y-auto px-4 py-4 pb-24 space-y-4 bg-slate-50/70">
          {/* ============================================================== */}
          {/* SCREEN 1: GOAL ENTRY */}
          {/* ============================================================== */}
          {screen === "goal" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  {t.goalTitle}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">{t.goalSub}</p>
              </div>

              {/* Categorized Quick Presets */}
              <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  {t.presetsLabel}
                </div>

                {/* Category Tabs */}
                <div className="grid grid-cols-3 gap-1.5">
                  {PRESET_CATEGORIES.map((cat) => {
                    const isActive = presetCategory === cat.id;
                    const CatIcon =
                      cat.id === "automobile"
                        ? Car
                        : cat.id === "electronics"
                        ? Smartphone
                        : Briefcase;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setPresetCategory(cat.id)}
                        className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                          isActive
                            ? "bg-slate-900 border-slate-900 text-white shadow-sm"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <CatIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {lang === "en" ? cat.labelEn : cat.labelHi}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Items in Selected Category */}
                <div className="grid grid-cols-2 gap-2">
                  {(
                    PRESET_CATEGORIES.find((c) => c.id === presetCategory)
                      ?.items || []
                  ).map((item) => {
                    const selected = goal.goalName === item.data.goalName;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handlePreset(item.data)}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left transition ${
                          selected
                            ? "bg-emerald-50 border-emerald-400 text-emerald-900"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <div>{lang === "en" ? item.tagEn : item.tagHi}</div>
                        <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                          {fmtINR(item.data.currentCost)} ·{" "}
                          {item.data.horizonMonths}m
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Goal Input Form */}
              <form
                onSubmit={handleGeneratePlan}
                className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3.5"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.fields.goalName}
                  </label>
                  <input
                    type="text"
                    value={goal.goalName}
                    onChange={(e) =>
                      setGoal({ ...goal, goalName: e.target.value })
                    }
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.currentCost}
                    </label>
                    <input
                      type="number"
                      min={5000}
                      step={1000}
                      value={goal.currentCost}
                      onChange={(e) =>
                        setGoal({
                          ...goal,
                          currentCost: Math.max(
                            1000,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.horizon}:{" "}
                      <span className="text-emerald-700">
                        {goal.horizonMonths}m
                      </span>
                    </label>
                    <input
                      type="range"
                      min={6}
                      max={36}
                      value={goal.horizonMonths}
                      onChange={(e) =>
                        setGoal({
                          ...goal,
                          horizonMonths: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-600 mt-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.currentSavings}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={goal.currentSavings}
                      onChange={(e) =>
                        setGoal({
                          ...goal,
                          currentSavings: Math.max(
                            0,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.monthlySip}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={goal.monthlyContribution}
                      onChange={(e) =>
                        setGoal({
                          ...goal,
                          monthlyContribution: Math.max(
                            0,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.monthlyIncome}
                    </label>
                    <input
                      type="number"
                      min={5000}
                      step={1000}
                      value={goal.monthlyIncome}
                      onChange={(e) =>
                        setGoal({
                          ...goal,
                          monthlyIncome: Math.max(
                            1000,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.inflation}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.5}
                      value={Number((goal.inflationRate * 100).toFixed(1))}
                      onChange={(e) =>
                        setGoal({
                          ...goal,
                          inflationRate: Math.max(
                            0,
                            Math.min(0.25, (Number(e.target.value) || 0) / 100)
                          ),
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.incomeStability}
                    </label>
                    <select
                      value={goal.incomeStability}
                      onChange={(e) =>
                        setGoal({ ...goal, incomeStability: e.target.value })
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="stable">{t.stable}</option>
                      <option value="variable">{t.variable}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.fields.riskComfort}
                    </label>
                    <select
                      value={goal.riskComfort}
                      onChange={(e) =>
                        setGoal({ ...goal, riskComfort: e.target.value })
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="balanced">{t.balanced}</option>
                      <option value="conservative">{t.conservative}</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm flex items-center justify-center gap-2 transition"
                >
                  <Sliders className="w-4 h-4" />
                  {t.generateBtn}
                </button>
              </form>
            </div>
          )}

          {/* ============================================================== */}
          {/* SCREEN 2: PLAN */}
          {/* ============================================================== */}
          {screen === "plan" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    {goal.goalName}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {goal.horizonMonths} {t.months} ·{" "}
                    {fmtINR(goal.currentSavings)} +{" "}
                    {fmtINR(goal.monthlyContribution)}/mo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setScreen("goal")}
                  className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg hover:bg-emerald-100"
                >
                  Edit
                </button>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500">
                    {t.inflatedTarget}
                  </div>
                  <div className="text-lg font-bold text-slate-900 mt-0.5">
                    {fmtINR(plan.inflatedTarget)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    @ {(goal.inflationRate * 100).toFixed(1)}% p.a.
                  </div>
                </div>
                <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500">
                    {t.projectedCorpus}
                  </div>
                  <div className="text-lg font-bold text-emerald-700 mt-0.5">
                    {fmtINR(plan.projectedCorpus)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    ~{(plan.blendedRate * 100).toFixed(1)}% blended p.a.
                  </div>
                </div>
              </div>

              {/* Feasibility Verdict Banner */}
              <div
                className={`rounded-2xl p-3.5 border ${
                  plan.canReachWithoutEquity
                    ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                    : "bg-amber-50 border-amber-200 text-amber-950"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {plan.canReachWithoutEquity ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs leading-relaxed">
                    <div className="font-bold">{t.noEquityTitle}</div>
                    {plan.canReachWithoutEquity ? (
                      <p className="mt-0.5">{t.noEquityYes}</p>
                    ) : (
                      <p className="mt-0.5">
                        {t.noEquityNo}{" "}
                        <span className="font-bold">
                          {fmtINR(plan.requiredMonthlyTopup)}/mo
                        </span>{" "}
                        ({t.shortfallLabel}: {fmtINR(plan.shortfall)}),{" "}
                        {t.orExtend}{" "}
                        <span className="font-bold">
                          ~{Math.max(1, plan.extraMonthsNeeded)} {t.months}
                        </span>
                        .
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Allocation Split Card */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  {t.allocationSplit}
                </div>
                <div className="w-full h-4 rounded-full overflow-hidden flex bg-slate-100">
                  <div
                    style={{ width: `${plan.initialSplit.savingsPct}%` }}
                    className="bg-emerald-500 h-full transition-all"
                  />
                  <div
                    style={{ width: `${plan.initialSplit.debtPct}%` }}
                    className="bg-indigo-500 h-full transition-all"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center justify-between bg-emerald-50/70 px-2.5 py-2 rounded-xl border border-emerald-100">
                    <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      {lang === "en" ? "Savings" : "सेविंग्स"}
                    </span>
                    <span className="font-bold text-emerald-800">
                      {plan.initialSplit.savingsPct}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between bg-indigo-50/70 px-2.5 py-2 rounded-xl border border-indigo-100">
                    <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                      {lang === "en" ? "Debt MF" : "डेट फंड"}
                    </span>
                    <span className="font-bold text-indigo-800">
                      {plan.initialSplit.debtPct}%
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                  <span>{t.glideNote}</span>
                </p>
              </div>

              {/* Trajectory Chart */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
                <div className="text-xs font-bold text-slate-800 mb-3">
                  {t.chartTitle}
                </div>
                <div className="relative h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={plan.glidePath}
                      margin={{ top: 6, right: 8, left: -16, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="corpusGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#10b981"
                            stopOpacity={0.35}
                          />
                          <stop
                            offset="95%"
                            stopColor="#10b981"
                            stopOpacity={0.03}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: "#64748b" }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: "#64748b" }}
                        tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                      />
                      <Tooltip
                        formatter={(val) => fmtINR(val)}
                        contentStyle={{
                          borderRadius: "12px",
                          fontSize: "11px",
                          border: "1px solid #e2e8f0",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="corpus"
                        name={t.projectedCorpus}
                        stroke="#059669"
                        strokeWidth={2.5}
                        fill="url(#corpusGrad)"
                      />
                      <ReferenceLine
                        y={plan.inflatedTarget}
                        stroke="#f59e0b"
                        strokeDasharray="4 4"
                        label={{
                          value: "Target",
                          position: "insideTopRight",
                          fontSize: 10,
                          fill: "#b45309",
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <button
                type="button"
                onClick={handleActivatePlan}
                className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition"
              >
                {t.activateBtn}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* SCREEN 3: DASHBOARD */}
          {/* ============================================================== */}
          {screen === "dashboard" && (
            <div className="space-y-4">
              {/* Hero Progress Card */}
              <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white rounded-2xl p-4 shadow-md space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-emerald-300 font-semibold uppercase tracking-wider">
                      {t.planVersion} v{planVersions[0]?.version || 1}
                    </div>
                    <h2 className="text-lg font-bold">{goal.goalName}</h2>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      plan.onTrack
                        ? "bg-emerald-400/20 text-emerald-300"
                        : "bg-amber-400/20 text-amber-300"
                    }`}
                  >
                    {fundedPct}% {lang === "en" ? "Funded" : "पूर्ण"}
                  </span>
                </div>

                <div className="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${fundedPct}%` }}
                    className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                  <div>
                    <div className="text-slate-400 text-[10px]">
                      {t.projectedCorpus}
                    </div>
                    <div className="font-bold text-white">
                      {fmtINR(plan.projectedCorpus)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 text-[10px]">
                      {t.inflatedTarget}
                    </div>
                    <div className="font-bold text-emerald-300">
                      {fmtINR(plan.inflatedTarget)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 text-[10px]">SIP / Mo</div>
                    <div className="font-bold text-white">
                      {fmtINR(goal.monthlyContribution)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Simulated Holdings */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    {t.holdingsTitle}
                  </div>
                  <button
                    type="button"
                    onClick={handleRunMonitor}
                    className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg hover:bg-indigo-100 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {t.monitorBtn}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <div className="text-[11px] text-slate-600">
                      {lang === "en" ? "Savings" : "सेविंग्स"} (
                      {plan.initialSplit.savingsPct}%)
                    </div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {fmtINR(savingsHolding)}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-medium">
                      {(goal.savingsRate * 100).toFixed(2)}% p.a.
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100">
                    <div className="text-[11px] text-slate-600">
                      {lang === "en" ? "Debt MF" : "डेट फंड"} (
                      {plan.initialSplit.debtPct}%)
                    </div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {fmtINR(debtHolding)}
                    </div>
                    <div className="text-[10px] text-indigo-700 font-medium">
                      {(goal.debtRate * 100).toFixed(2)}% p.a.
                    </div>
                  </div>
                </div>
              </div>

              {/* Simulate Real-World Events */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    {t.simEventsTitle}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {t.simEventsSub}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSimulateEvent("price_shock")}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-left transition"
                  >
                    <TrendingUp className="w-4 h-4 text-amber-600 mb-1" />
                    <div className="text-xs font-bold text-slate-900">
                      {t.evPrice}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Year 1 Inflation
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateEvent("rate_cut")}
                    className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-left transition"
                  >
                    <TrendingDown className="w-4 h-4 text-indigo-600 mb-1" />
                    <div className="text-xs font-bold text-slate-900">
                      {t.evRate}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Month 6 Macro
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateEvent("income_raise")}
                    className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-left transition"
                  >
                    <Briefcase className="w-4 h-4 text-emerald-600 mb-1" />
                    <div className="text-xs font-bold text-slate-900">
                      {t.evRaise}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Month 12 Hike
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateEvent("job_loss")}
                    className="p-3 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-left transition"
                  >
                    <Clock className="w-4 h-4 text-rose-600 mb-1" />
                    <div className="text-xs font-bold text-slate-900">
                      {t.evLoss}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Month 12 Shock
                    </div>
                  </button>
                </div>
              </div>

              {/* Plan Versions & Consent Ledger */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
                <div className="text-xs font-bold text-slate-800">
                  {t.ledgerTitle}
                </div>
                <div className="space-y-2">
                  {planVersions.map((pv) => (
                    <div
                      key={pv.version}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          v{pv.version}
                        </span>{" "}
                        <span className="text-slate-600">
                          · {pv.savingsPct}% Sav / {pv.debtPct}% Debt ·{" "}
                          {fmtINR(pv.monthlySip)}/mo
                        </span>
                        <div className="text-[10px] text-slate-400">
                          {pv.note}
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {pv.timestamp}
                      </span>
                    </div>
                  ))}
                  {consents.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between text-[11px] px-2.5 py-2 rounded-xl bg-emerald-50/60 border border-emerald-100"
                    >
                      <span className="text-slate-700">
                        <strong className="uppercase">{c.decision}</strong>:{" "}
                        {c.note}
                      </span>
                      <span className="text-slate-400">{c.timestamp}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* SCREEN 4: ALERT & AI EXPLANATION */}
          {/* ============================================================== */}
          {screen === "alert" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-lg font-bold text-slate-900">
                  {t.alertTitle}
                </h1>
                <span className="text-xs font-semibold text-slate-500">
                  {pendingRecs.length} pending
                </span>
              </div>

              {recommendations.length === 0 ? (
                <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center space-y-3">
                  <Bell className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">{t.noAlerts}</p>
                  <button
                    type="button"
                    onClick={() => setScreen("dashboard")}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                  >
                    {t.nav.dashboard}
                  </button>
                </div>
              ) : (
                recommendations.map((rec) => {
                  const exp = rec.explanation[lang];
                  const isPending = rec.status === "pending";
                  return (
                    <div
                      key={rec.id}
                      className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              rec.severity === "action_required"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-indigo-100 text-indigo-800"
                            }`}
                          >
                            {rec.eventType.replace("_", " ")}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {rec.createdAt}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            rec.status === "approved"
                              ? "bg-emerald-100 text-emerald-700"
                              : rec.status === "rejected"
                              ? "bg-slate-200 text-slate-600"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {rec.status}
                        </span>
                      </div>

                      <div className="font-bold text-sm text-slate-900">
                        {exp.headline}
                      </div>

                      <div className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <div>
                          <span className="font-semibold text-slate-900">
                            {t.whatHappened}:{" "}
                          </span>
                          {exp.whatHappened}
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900">
                            {t.whyItMatters}:{" "}
                          </span>
                          {exp.whyItMatters}
                        </div>
                        <div className="pt-1 border-t border-slate-200 flex items-start gap-1.5 text-emerald-900">
                          <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>{t.aiRecommendation}: </strong>
                            {exp.recommendedAction}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-slate-600">
                          {t.tradeOffs}
                        </div>
                        {exp.tradeOffs.map((item, idx) => (
                          <div
                            key={idx}
                            className="text-[11px] text-slate-600 flex items-start gap-1.5"
                          >
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </div>
                        ))}
                      </div>

                      {isPending && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecId(rec.id);
                            setScreen("approval");
                          }}
                          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                        >
                          {t.reviewApproveBtn}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* SCREEN 5: EXPLICIT CONSENT & APPROVAL */}
          {/* ============================================================== */}
          {screen === "approval" && (
            <div className="space-y-4">
              <h1 className="text-lg font-bold text-slate-900">
                {t.approvalTitle}
              </h1>

              {!activeRec || activeRec.status !== "pending" ? (
                <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center space-y-3">
                  <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto" />
                  <p className="text-xs text-slate-500">{t.noPending}</p>
                  <button
                    type="button"
                    onClick={() => setScreen("dashboard")}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                  >
                    {t.nav.dashboard}
                  </button>
                </div>
              ) : (
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
                  <div className="text-sm font-bold text-slate-900">
                    {activeRec.explanation[lang].headline}
                  </div>

                  {/* Side-by-side Diff Table */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden text-xs">
                    <div className="grid grid-cols-3 bg-slate-100 font-bold text-slate-700 px-3 py-2">
                      <div>Metric</div>
                      <div>{t.currentPlanCol}</div>
                      <div className="text-emerald-700">
                        {t.proposedPlanCol}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 px-3 py-2.5 border-t border-slate-100">
                      <div className="text-slate-500">{t.monthlySipRow}</div>
                      <div className="font-medium">
                        {fmtINR(goal.monthlyContribution)}
                      </div>
                      <div className="font-bold text-emerald-700">
                        {fmtINR(activeRec.proposedSip)}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 px-3 py-2.5 border-t border-slate-100 bg-slate-50/60">
                      <div className="text-slate-500">{t.splitRow}</div>
                      <div className="font-medium">
                        {plan.initialSplit.savingsPct}/
                        {plan.initialSplit.debtPct}
                      </div>
                      <div className="font-bold text-emerald-700">
                        {activeRec.proposedSplit.savingsPct}/
                        {activeRec.proposedSplit.debtPct}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 px-3 py-2.5 border-t border-slate-100">
                      <div className="text-slate-500">{t.targetRow}</div>
                      <div className="font-medium">
                        {fmtINR(plan.inflatedTarget)}
                      </div>
                      <div className="font-bold text-slate-900">
                        {fmtINR(activeRec.updatedTarget)}
                      </div>
                    </div>
                  </div>

                  {/* SEBI-aligned Explicit Consent Checkbox */}
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5 accent-emerald-600 w-4 h-4 shrink-0"
                    />
                    <span className="text-[11px] text-emerald-950 leading-relaxed">
                      {t.consentCheck}
                    </span>
                  </label>

                  <input
                    type="text"
                    value={consentNote}
                    onChange={(e) => setConsentNote(e.target.value)}
                    placeholder={t.notePlaceholder}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleDecision("rejected")}
                      className="py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      {t.rejectBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision("approved")}
                      className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {t.approveBtn}
                    </button>
                  </div>
                </div>
              )}

              <p className="text-[10px] text-slate-500 text-center px-2">
                {t.disclaimer}
              </p>
            </div>
          )}
        </main>

        {/* Bottom Mobile Navigation (5 Screens) */}
        <nav className="bg-white border-t border-slate-200 px-2 py-2 grid grid-cols-5 gap-1 sticky bottom-0 z-20">
          {[
            { id: "goal", icon: Target, label: t.nav.goal },
            { id: "plan", icon: PieChart, label: t.nav.plan },
            { id: "dashboard", icon: LayoutDashboard, label: t.nav.dashboard },
            {
              id: "alert",
              icon: Bell,
              label: t.nav.alert,
              badge: pendingRecs.length,
            },
            { id: "approval", icon: ShieldCheck, label: t.nav.approval },
          ].map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScreen(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl transition ${
                  active
                    ? "text-emerald-700 bg-emerald-50 font-bold"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{item.label}</span>
                {item.badge > 0 && (
                  <span className="absolute top-1 right-2.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Architecture & Simulated API Log Modal */}
        {showArchModal && (
          <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-4 shadow-2xl space-y-3 max-h-[80vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="font-bold text-sm text-slate-900">
                  MVP Architecture & Simulated API Log
                </div>
                <button
                  type="button"
                  onClick={() => setShowArchModal(false)}
                  className="text-slate-400 hover:text-slate-700 text-xs font-bold px-2 py-1"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">
                    Engine (Pure Python)
                  </div>
                  <div className="text-slate-500">
                    Zero AI · Deterministic Glide Path
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">
                    Backend (FastAPI)
                  </div>
                  <div className="text-slate-500">
                    goals, plan, events, decision
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">
                    DB (PostgreSQL)
                  </div>
                  <div className="text-slate-500">
                    7 tables + consent ledger
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">AI + Monitor</div>
                  <div className="text-slate-500">JSON Schema + Daily Cron</div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-700">
                  Live Simulated API Trace
                </div>
                {apiLogs.map((log, i) => (
                  <div
                    key={i}
                    className="text-[10px] font-mono bg-slate-900 text-emerald-300 p-2 rounded-lg"
                  >
                    <span className="text-amber-300">{log.method}</span>{" "}
                    {log.path} [{log.status}] — {log.detail}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
