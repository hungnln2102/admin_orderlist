const personalDebitTransactionService = require("../services/personalDebitTransactionService");
const balanceRecoveryService = require("../services/vpbankPersonalBalanceRecoveryService");

function recoveryPayload(req) {
  return { ...req.body, actorId: req.session?.user?.id || req.session?.user?.userid || req.session?.user?.username };
}

function respond(handler, status = 200) {
  return async (req, res, next) => {
    try {
      const result = await handler(req);
      return res.status(status).json({ success: true, data: result });
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = {
  getBalanceRecoveries: respond((req) => balanceRecoveryService.listRecoveryCases(req.query)),
  allocateBalanceRecovery: respond((req) => balanceRecoveryService.allocateRecovery(req.params.id, recoveryPayload(req)), 201),
  reverseBalanceRecoveryAllocation: respond((req) => balanceRecoveryService.reverseRecoveryAllocation(req.params.id, req.params.allocationId, recoveryPayload(req))),
  getWorkspace: respond((req) => personalDebitTransactionService.getPersonalDebitWorkspace(req.query)),
  createTransaction: respond((req) => personalDebitTransactionService.createPersonalDebitTransaction(req.body), 201),
  updateTransactionCategory: respond((req) => personalDebitTransactionService.updateTransactionCategory(req.params.id, req.body.categoryId)),
  transferTransactionToCash: respond((req) => personalDebitTransactionService.transferPersonalTransactionToCash(req.params.id, req.body?.cashAccountId || null)),
  createCategory: respond((req) => personalDebitTransactionService.createCategory(req.body), 201),
  updateCategory: respond((req) => personalDebitTransactionService.updateCategory(req.params.id, req.body)),
  archiveCategory: respond((req) => personalDebitTransactionService.archiveCategory(req.params.id)),
};
