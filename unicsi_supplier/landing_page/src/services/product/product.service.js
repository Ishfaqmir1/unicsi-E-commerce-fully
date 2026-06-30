import api from "../../api";
import axios from "axios";
import { getToken } from "../../utils/auth";

const API_URL = import.meta.env.VITE_API_URL;

/** List active categories for dropdown (public endpoint). */
export const getCategories = async () => {
    try {
        const response = await axios.get(`${API_URL}/categories`, {
            headers: { "Content-Type": "application/json" },
        });
        return response.data?.data ?? response.data ?? [];
    } catch (error) {
        throw error;
    }
};

export const addProduct = async (productData) => {
    try {
        const response = await axios.post(`${API_URL}/suppliers/stores/products`,
            productData,
            {
                headers: {
                    "Content-Type": "multipart/form-data",
                    authorization: "Bearer " + getToken(),
                }
            }
        );
        return response.data;
    } catch (error) {
        throw error;
    }
}

export const getProducts = async ({ page = 1, limit = 10 } = {}) => {
    try {
        const response = await axios.get(`${API_URL}/suppliers/stores/products`, {
            params: { page, limit },
            headers: {
                "Content-Type": "application/json",
                authorization: "Bearer " + getToken(),
            }
        });
        return response.data;
    } catch (error) {
        throw error;
    }
}


// get single product
export const getSingleProduct = async (productId) => {
    try {
        const response = await axios.get(`${API_URL}/suppliers/stores/products/${productId}`, {
            headers: {
                "Content-Type": "application/json",
                authorization: "Bearer " + getToken(),
            }
        });
        return response.data;
    } catch (error) {
        throw error;
    }
}


// update product
export const updateProduct = async (productId, productData) => {
    try {
        const response = await axios.put(`${API_URL}/suppliers/stores/products/${productId}`,
            productData,
            {
                headers: {
                    "Content-Type": "multipart/form-data",
                    authorization: "Bearer " + getToken(),
                }
            }
        );
        return response.data;
    } catch (error) {
        throw error;
    }
}

// delete product
export const deleteProduct = async (productId) => {
    try {
        const response = await axios.delete(`${API_URL}/suppliers/stores/products/${productId}`, {
            headers: {
                "Content-Type": "application/json",
                authorization: "Bearer " + getToken(),
            }
        });
        return response.data;
    } catch (error) {
        throw error;
    }
}

// update inventory
export const updateInventory = async (sku, inventoryData) => {
    try {
        const response = await axios.put(`${API_URL}/suppliers/stores/inventory/${sku}`,
            inventoryData,
            {
                headers: {
                    "Content-Type": "application/json",
                    authorization: "Bearer " + getToken(),
                }
            }
        );
        return response.data;
    } catch (error) {
        throw error;
    }
}



