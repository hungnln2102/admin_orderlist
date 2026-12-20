const express = require("express");
const router = express.Router();
const creditController = require("../controllers/creditController");

// GET /api/credits?group=available|unavailable&search=...&page=1&limit=20
router.get("/", creditController.getCreditNotes);
router.get("/applications", creditController.getCreditApplications);
router.get('/refund-options',async(req,res)=>{
  try {res.json(await require('../services/creditRefundService').options(req.query.search));}
  catch(error){res.status(500).json({error:'Không thể tải STK, biên lai và credit khả dụng.'});}
});
router.post('/:id/refund',async(req,res)=>{
  try {res.json(await require('../services/creditRefundService').refund(req.params.id,req.body,req.session?.user?.userid||req.session?.user?.username||'ADMIN'));}
  catch(error){res.status(400).json({error:require('@/utils/clientError').getClientErrorMessage(error,'Không thể ghi nhận hoàn credit.')});}
});

module.exports = router;
