"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { listCategories, type Category } from "@/lib/api/categories";


const SourceProductPage = () => {
  const [image, setImage] = useState<File | null>(null);
  const [url, setUrl] = useState("");

  const [productName, setProductName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [expectedDailyOrders, setExpectedDailyOrders] = useState("");
  const [loading, setLoading] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<Category[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [submitMessage, setSubmitMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const selectedCategory = useMemo(
    () => categoryOptions.find((category) => String(category.id) === categoryId) ?? null,
    [categoryId, categoryOptions],
  );

  const clearFeedback = () => setSubmitMessage(null);

  useEffect(() => {
    let active = true;

    const loadCategories = async () => {
      setCategoryLoading(true);
      setCategoryError(null);
      try {
        const rows = await listCategories({ active: true, featured: true });
        if (!active) return;
        setCategoryOptions(
          rows.filter(
            (row) =>
              row?.is_active !== false &&
              row?.is_featured === true &&
              String(row?.name || "").trim(),
          ),
        );
      } catch (error: unknown) {
        if (!active) return;
        setCategoryOptions([]);
        setCategoryError(
          error instanceof Error
            ? error.message
            : "Failed to load categories.",
        );
      } finally {
        if (active) {
          setCategoryLoading(false);
        }
      }
    };

    void loadCategories();

    return () => {
      active = false;
    };
  }, []);

  const handleImageChange = (file: File | null) => {
    clearFeedback();
    if (file) {
      setImage(file);
      setUrl("");
    } else {
      setImage(null);
    }
  };

  const handleUrlChange = (value: string) => {
    clearFeedback();
    setUrl(value);
    if (value) {
      setImage(null);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!productName.trim() || !categoryId || !price || !expectedDailyOrders) {
      setSubmitMessage({ type: "error", text: "All fields are required." });
      return;
    }

    if (!image && !url) {
      setSubmitMessage({
        type: "error",
        text: "Provide either Image upload or Product URL.",
      });
      return;
    }

    try {
      setLoading(true);

      const formData = new FormData();
      formData.append("productName", productName.trim());
      formData.append(
        "productCategory",
        selectedCategory?.name?.trim() || categoryId,
      );
      formData.append("productCategoryId", categoryId);
      formData.append("expectedPrice", price);
      formData.append("expectedDailyOrders", expectedDailyOrders);

      if (image) {
        formData.append("productImage", image);
      } else if (url) {
        formData.append("productUrl", url);
      }

      const res = await apiClient.postForm("dropshipper/source-requests", formData);
      console.log("API RESPONSE:", res.data);

      setSubmitMessage({
        type: "success",
        text: "Request submitted successfully.",
      });

      setProductName("");
      setCategoryId("");
      setPrice("");
      setExpectedDailyOrders("");
      setUrl("");
      setImage(null);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
    } catch (err: any) {
      console.error(err);
      setSubmitMessage({
        type: "error",
        text: err?.message || "Failed to submit request.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-6xl grid gap-10 items-center md:grid-cols-5 md:px-4">
        <div className="md:col-span-2 space-y-4 order-2 md:order-1">
          <h1 className="text-3xl font-bold text-gray-800 sm:text-4xl">
            Can't find what you need?
          </h1>
          <p className="text-base text-gray-600 sm:text-lg">
            Tell us what you're looking for and we'll try to source it for you.
          </p>
        </div>

        <div className="md:col-span-3 flex justify-center order-1 md:order-2">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-lg p-6 sm:p-8 md:p-10">
            <h2 className="text-2xl font-semibold text-gray-800 mb-6 sm:text-3xl">
              Your Search Ends Here!
            </h2>

            <form onSubmit={handleSubmit} className="space-y-5">
              <input
                type="text"
                value={productName}
                onChange={(e) => {
                  clearFeedback();
                  setProductName(e.target.value);
                }}
                placeholder="Enter product name"
                className="w-full px-4 py-3 border rounded-xl text-sm sm:text-base focus:border-green-400 focus:outline-none"
              />

              <select
                value={categoryId}
                onChange={(e) => {
                  clearFeedback();
                  setCategoryId(e.target.value);
                }}
                disabled={categoryLoading || categoryOptions.length === 0}
                className="w-full px-4 py-3 border rounded-xl text-sm sm:text-base focus:border-green-400 focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100"
              >
                <option value="">
                  {categoryLoading
                    ? "Loading categories..."
                    : "Select featured category"}
                </option>
                {categoryOptions.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {categoryError && (
                <p className="text-xs text-red-600">{categoryError}</p>
              )}
              {!categoryLoading &&
                !categoryError &&
                categoryOptions.length === 0 && (
                  <p className="text-xs text-amber-700">
                    No featured category available. Ask admin to mark category as
                    featured first.
                  </p>
                )}

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm text-gray-700 mb-2 block">
                    Upload image
                  </span>
                  <input
                    ref={imageInputRef}
                    type="file"
                    disabled={!!url}
                    onChange={(e) => handleImageChange(e.target.files?.[0] || null)}
                    className={`w-full text-sm border rounded-xl p-3 ${
                      url ? "opacity-50 cursor-not-allowed" : ""
                    }`}
                  />
                </label>

                <label className="block">
                  <span className="text-sm text-gray-700 mb-2 block">
                    Or product URL
                  </span>
                  <input
                    type="url"
                    value={url}
                    disabled={!!image}
                    onChange={(e) => handleUrlChange(e.target.value)}
                    placeholder="https://product-link.com"
                    className={`w-full px-4 py-3 border rounded-xl text-sm sm:text-base ${
                      image ? "opacity-50 cursor-not-allowed" : ""
                    }`}
                  />
                </label>
              </div>

              <input
                type="number"
                value={price}
                onChange={(e) => {
                  clearFeedback();
                  setPrice(e.target.value);
                }}
                placeholder="Enter expected price"
                className="w-full px-4 py-3 border rounded-xl text-sm sm:text-base focus:border-green-400 focus:outline-none"
              />

              <input
                type="number"
                value={expectedDailyOrders}
                onChange={(e) => {
                  clearFeedback();
                  setExpectedDailyOrders(e.target.value);
                }}
                placeholder="Enter expected daily orders"
                className="w-full px-4 py-3 border rounded-xl text-sm sm:text-base focus:border-green-400 focus:outline-none"
              />

              {submitMessage && (
                <div
                  className={`rounded-xl px-4 py-3 text-sm ${
                    submitMessage.type === "success"
                      ? "border border-green-200 bg-green-50 text-green-700"
                      : "border border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {submitMessage.text}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#61ca6b] text-white py-3.5 rounded-xl text-base font-medium hover:opacity-90 transition duration-150"
              >
                {loading ? "Submitting..." : "Submit Request"}
              </button>
            </form>
          </div>
        </div>
      </div>

    </div>
  );
};

export default SourceProductPage;
