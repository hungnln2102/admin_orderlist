export function calculateSavingsProfit(principal: number, annualRate: number, deductionRate = 0) {
  const annualGross = principal * annualRate / 100;
  const annualDeduction = annualGross * deductionRate / 100;
  return { annualGross, annualDeduction, annualNet: annualGross * (1 - deductionRate / 100) };
}
