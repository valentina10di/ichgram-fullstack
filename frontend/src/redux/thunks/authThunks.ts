import { createAsyncThunk } from '@reduxjs/toolkit';
import { AxiosError } from 'axios';
import api from '../../services/axios';
import { API_ROUTES, AUTH_TOKEN_KEY } from '../../utils/constants';
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
} from '../../types/user.types';

interface ApiErrorResponse {
  message?: string;
}

export interface ResetPasswordPayload {
  identifier: string;
}

export interface ResetPasswordResponse {
  message?: string;
}

export const loginUser = createAsyncThunk<
  AuthResponse,
  LoginPayload,
  { rejectValue: string }
>('auth/loginUser', async (credentials, { rejectWithValue }) => {
  try {
    const response = await api.post<AuthResponse>(
      `${API_ROUTES.AUTH}/login`,
      credentials
    );

    if (response.data.token) {
      localStorage.setItem(AUTH_TOKEN_KEY, response.data.token);
    }

    return response.data;
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || 'Ошибка при входе в аккаунт'
    );
  }
});

export const registerUser = createAsyncThunk<
  AuthResponse,
  RegisterPayload,
  { rejectValue: string }
>('auth/registerUser', async (userData, { rejectWithValue }) => {
  try {
    const response = await api.post<AuthResponse>(
      `${API_ROUTES.AUTH}/register`,
      userData
    );

    if (response.data.token) {
      localStorage.setItem(AUTH_TOKEN_KEY, response.data.token);
    }

    return response.data;
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || 'Ошибка при регистрации'
    );
  }
});

export const resetPassword = createAsyncThunk<
  ResetPasswordResponse,
  ResetPasswordPayload,
  { rejectValue: string }
>('auth/resetPassword', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ResetPasswordResponse>(
      `${API_ROUTES.AUTH}/reset-password`,
      payload
    );

    return response.data;
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || 'Failed to send reset link.'
    );
  }
});