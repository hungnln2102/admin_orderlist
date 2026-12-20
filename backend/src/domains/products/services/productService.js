// Stable service entry point. Each operation has one owning implementation.
module.exports = {
  ...require("./catalogPriceQueryService"),
  ...require("./catalogTermMutationService"),
  ...require("./catalogTermDescriptionService"),
  ...require("./supplierCostService"),
  ...require("./packageProductService"),
};
