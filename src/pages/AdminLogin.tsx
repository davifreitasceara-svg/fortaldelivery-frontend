import { FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Eye, EyeOff, Lock, UserCircle2 } from 'lucide-react'
import { apiFetch, AuthUser, setAuthSession } from '../lib/api'

export function AdminLogin() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        },
      )
      qc.clear()
      setAuthSession(data.token, data.user)
      if (data.user.role === 'master') {
        navigate('/admin/clientes')
      } else {
        navigate('/admin/pedidos')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Usuário ou senha inválido!')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="h-screen w-screen overflow-hidden flex items-center justify-center relative"
      style={{
        backgroundImage: "url('/assets/img/fortaldelivery/fd_background_login.png')",
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center center',
        backgroundSize: 'cover',
      }}
    >
      {/* Overlay exatamente como no login original */}
      <div
        className="absolute inset-0"
        style={{ background: 'rgba(0, 0, 0, 0.2)' }}
      />

      {/* Card glassmorphism original */}
      <div
        className="relative z-10 w-full max-w-[450px] mx-5 text-center"
        style={{
          background: 'rgba(255, 255, 255, 0.15)',
          backdropFilter: 'blur(15px)',
          WebkitBackdropFilter: 'blur(15px)',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          borderRadius: '20px',
          padding: '40px',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
        }}
      >
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <img
            src="/assets/img/fortaldelivery/logo_new.png"
            alt="FortalDelivery Icon"
            className="max-h-[50px] w-auto"
          />
          <img
            src="/assets/img/fortaldelivery/logo_white.png"
            alt="FortalDelivery"
            className="max-h-[40px] w-auto"
          />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-left">
          <div className="relative">
            <UserCircle2 className="w-5 h-5 text-white/75 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Usuário"
              className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-white/15 border border-white/25 text-white placeholder:text-white/70 outline-none focus:bg-white/20 focus:border-white/50 text-sm font-medium transition"
            />
          </div>

          <div className="relative">
            <Lock className="w-5 h-5 text-white/75 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha"
              className="w-full pl-12 pr-12 py-3.5 rounded-xl bg-white/15 border border-white/25 text-white placeholder:text-white/70 outline-none focus:bg-white/20 focus:border-white/50 text-sm font-medium transition"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/75 hover:text-white cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-600/85 border border-rose-300/40 text-white text-xs font-bold text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#bd1826] to-[#e87238] hover:brightness-110 active:scale-[0.99] text-white font-extrabold text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
          >
            <span>{loading ? 'Entrando...' : 'Entrar'}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </div>
  )
}
