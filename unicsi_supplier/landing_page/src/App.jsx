import { BrowserRouter, Routes, Route } from "react-router-dom";
import React, { Suspense, lazy } from "react";

import Login from "./pages/login";
import Signup from "./pages/signup";
import ForgotPassword from "./pages/forgot-password";

import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./auth/AuthContext";
import { Navigate } from "react-router-dom";

import "./App.css";

const NotFound = lazy(() => import("./pages/NotFound"));
const MainLayout = lazy(() => import("./components/layout/MainLayout"));
const ManageProducts = lazy(() => import("./products/ManageProducts"));
const ManageOrders = lazy(() => import("./products/ManageOrder"));
const RtoReturnsPage = lazy(() => import("./products/RtoReturnsPage"));
const ProductRequirement = lazy(() => import("./products/ProductRequirementPage"));
const ProfilePage = lazy(() => import("./pages/profile"));
const ChangePasswordPage = lazy(() => import("./pages/change-password"));
const AddProductForm = lazy(() => import("./pages/add-product-form"));
const ProductsList = lazy(() => import("./pages/products-list"));
const Settings = lazy(() => import("./pages/settings"));
const ReportsTable = lazy(() => import("./pages/ReportsTable"));
const SubmitTicket = lazy(() => import("./pages/SubmitTicket"));
const PaymentsPage = lazy(() => import("./pages/Payment"));
const Faq = lazy(() => import("./pages/Faqs"));
const Penalties = lazy(() => import("./pages/Penalties"));

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense
          fallback={
            <div
              style={{
                minHeight: "100vh",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#f4fbfc",
              }}
            >
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  border: "2px solid #0097b2",
                  borderTopColor: "transparent",
                  animation: "spin 0.8s linear infinite",
                }}
              />
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          }
        >
          <Routes>
            {/* Redirect root to login */}
            <Route path="/" element={<Navigate to="/login" replace />} />

            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />

            {/* SUPPLIER PANEL (with layout) */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["SUPPLIER"]}>
                  <MainLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/change-password" element={<ChangePasswordPage />} />
              <Route path="/order" element={<ManageOrders />} />
              <Route path="/products" element={<ProductsList />} />
              <Route path="/products/add" element={<AddProductForm />} />
              <Route
                path="/edit-product/:product_id"
                element={<AddProductForm />}
              />
              <Route
                path="/products/:product_id/clone"
                element={<AddProductForm />}
              />
              <Route path="/manage-products" element={<ManageProducts />} />
              <Route
                path="/product-requirement"
                element={<ProductRequirement />}
              />
              <Route path="/source-product" element={<ProductRequirement />} />
              <Route path="/reports" element={<ReportsTable />} />
              <Route path="/rto-returns" element={<RtoReturnsPage />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/supports" element={<SubmitTicket />} />
              <Route path="/payments" element={<PaymentsPage />} />
              <Route path="/faqs" element={<Faq />} />
              <Route path="/penalties" element={<Penalties />} />
            </Route>

            {/* 404 */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
