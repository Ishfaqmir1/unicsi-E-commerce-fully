'use client'

import { useState, useCallback } from 'react'

export interface ForgotPasswordResponse {
  success: boolean
  message: string
  data?: {
    retryAfterSeconds?: number
    expiresInSeconds?: number
  }
}

export function useForgotPassword() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [email, setEmail] = useState('')

  const requestPasswordReset = useCallback(async (userEmail: string) => {
    setLoading(true)
    setError(null)
    setSuccess(false)

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}auth/forgot-password/send-otp`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: userEmail,
          loginAs: 'RESELLER',
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.message || 'Failed to send reset OTP')
      }

      const data: ForgotPasswordResponse = await response.json()
      setEmail(userEmail)
      setSuccess(true)
      return data
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to process request'
      setError(errorMessage)
      console.error('[v0] Forgot password error:', errorMessage)
      throw err
    } finally {
      setLoading(false)
    }
  }, [])

  const resetState = useCallback(() => {
    setLoading(false)
    setError(null)
    setSuccess(false)
    setEmail('')
  }, [])

  return {
    loading,
    error,
    success,
    email,
    requestPasswordReset,
    resetState,
  }
}
