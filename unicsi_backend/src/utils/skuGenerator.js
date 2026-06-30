import { ProductVariant } from "../models/index.js";
import { Op } from "sequelize";

/**
 * Generate a structured SKU for a product variant.
 *
 * Format: UNI-<CAT>-<SUP>-<SEQ>
 *   UNI       — Platform prefix (Unicsi)
 *   <CAT>     — 3-char uppercase category code (from slug or name, e.g. ELE, CLO)
 *   <SUP>     — 4-char uppercase supplier code (first 4 chars of supplier name)
 *   <SEQ>     — 5-digit zero-padded sequence number per supplier
 *
 * Examples:
 *   UNI-ELE-RAVI-00001
 *   UNI-CLO-PRIY-00042
 *   UNI-ACC-TECH-00003
 */

/**
 * Derive a 3-char category code from category slug or name.
 */
function deriveCategoryCode(category) {
  if (!category) return "GEN"; // GENeral fallback

  const raw = (category.slug || category.name || "GEN")
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase();

  return raw.substring(0, 3).padEnd(3, "X");
}

/**
 * Derive a 4-char supplier code from supplier name.
 */
function deriveSupplierCode(supplierName) {
  if (!supplierName) return "XXXX";

  const raw = supplierName
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase();

  return raw.substring(0, 4).padEnd(4, "X");
}

/**
 * Get the next sequence number for a supplier by counting existing SKUs
 * that match the supplier prefix pattern.
 */
async function getNextSequence(supplierCode, transaction) {
  const prefix = `UNI-%-${supplierCode}-`;

  const lastVariant = await ProductVariant.findOne({
    where: {
      sku: { [Op.like]: `UNI-___-${supplierCode}-%` },
    },
    order: [["created_at", "DESC"]],
    attributes: ["sku"],
    transaction,
  });

  if (!lastVariant) return 1;

  // Extract the sequence number from the last SKU
  const parts = lastVariant.sku.split("-");
  const lastSeq = parseInt(parts[parts.length - 1], 10);

  return (isNaN(lastSeq) ? 0 : lastSeq) + 1;
}

/**
 * Generate a single SKU.
 *
 * @param {Object} options
 * @param {Object|null} options.category   - Category object with slug/name
 * @param {string}      options.supplierName - Supplier's name
 * @param {number}      [options.sequenceOffset=0] - Offset for batch generation (0-based)
 * @param {Object}      [options.transaction] - Sequelize transaction
 * @returns {Promise<string>} Generated SKU
 */
export async function generateSku({ category, supplierName, sequenceOffset = 0, transaction }) {
  const catCode = deriveCategoryCode(category);
  const supCode = deriveSupplierCode(supplierName);
  const nextSeq = await getNextSequence(supCode, transaction);
  const seq = String(nextSeq + sequenceOffset).padStart(5, "0");

  return `UNI-${catCode}-${supCode}-${seq}`;
}

/**
 * Generate SKUs for a batch of variants.
 *
 * @param {Object} options
 * @param {Object|null} options.category
 * @param {string}      options.supplierName
 * @param {number}      options.count - Number of SKUs to generate
 * @param {Object}      [options.transaction]
 * @returns {Promise<string[]>} Array of generated SKUs
 */
export async function generateSkuBatch({ category, supplierName, count, transaction }) {
  const catCode = deriveCategoryCode(category);
  const supCode = deriveSupplierCode(supplierName);
  const nextSeq = await getNextSequence(supCode, transaction);

  const skus = [];
  for (let i = 0; i < count; i++) {
    const seq = String(nextSeq + i).padStart(5, "0");
    skus.push(`UNI-${catCode}-${supCode}-${seq}`);
  }
  return skus;
}
