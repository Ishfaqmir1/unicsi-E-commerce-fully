export function mapToShopifyProduct(product) {
  const variants = product.variants || [];

  const hasColor = variants.some(v => v.option1);
  const hasSize = variants.some(v => v.option2);
  const hasMaterial = variants.some(v => v.option3);

  const optionDefs = [];

  if (hasColor) optionDefs.push({ label: "Color", key: "option1" });
  if (hasSize) optionDefs.push({ label: "Size", key: "option2" });
  if (hasMaterial) optionDefs.push({ label: "Material", key: "option3" });

  return {
    product: {
      title: product.title,
      body_html: product.description || "",
      vendor: product.brand || "Unbranded",
      product_type: product.category?.name || "General",
      status: product.lifecycle_status === "active" ? "active" : "draft",

      options: optionDefs.map(o => ({
        name: o.label
      })),

      variants: variants.map(v => {
        const item = {
          sku: v.sku || "",
          price: String(product.dropshipperSellingPrice || 0),
          inventory_management: "shopify",
          inventory_quantity: v.inventory_quantity || 0,
          weight: Number(v.weight_grams || 0),
          weight_unit: "g",
          taxable: true
        };

        optionDefs.forEach((opt, index) => {
          item[`option${index + 1}`] = v[opt.key];
        });

        return item;
      }),

      images: (product.images || []).map(img => ({
        src: img.image_url
      }))
    }
  };
}