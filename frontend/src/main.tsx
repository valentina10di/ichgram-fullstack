import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BrowserRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { store } from './redux/store.js'
import { setAccessToken } from './redux/slices/authSlice';
import { registerTokenSyncHandler } from './services/authTokenSync';

registerTokenSyncHandler((newToken) => {
  store.dispatch(setAccessToken(newToken));
});


createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Provider store={store}>
        <App />
      </Provider>
    </BrowserRouter>
  </StrictMode>,
)
