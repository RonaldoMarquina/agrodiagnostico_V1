// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AppRoutes } from '../src/app/router';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

afterEach(() => {
  cleanup();
});

const USER_PROFILE: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'productora@agro.test',
  display_name: 'Elena Quispe',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

const ADMIN_PROFILE: ProfileResponse = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'admin@agro.test',
  display_name: 'Carlos Admin',
  role: 'ADMIN',
  created_at: '2026-11-24T12:00:00Z',
};

describe('Etapa 4 (5.1) — Página pública de bienvenida (/)', () => {
  test('visitante anónimo ve alcance honesto en papa, expansión futura a maíz y CTAs a /login y /registro', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { name: /Apoyo orientativo para tu cultivo de papa/i }),
    ).toBeVisible();
    expect(screen.getByText(/no afirma certeza ni sustituye a un profesional agronómico/i)).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Cultivo de papa' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Maíz y otros cultivos' })).toBeVisible();
    expect(screen.getByRole('heading', { name: /Cómo funciona AgroDiagnóstico/i })).toBeVisible();

    const registerLinks = screen.getAllByRole('link', { name: /Crear cuenta|Registrarme/i });
    const loginLinks = screen.getAllByRole('link', { name: /Iniciar sesión|Ya tengo cuenta/i });
    expect(registerLinks.some((el) => el.getAttribute('href') === '/registro')).toBe(true);
    expect(loginLinks.some((el) => el.getAttribute('href') === '/login')).toBe(true);
  });

  test('usuario agricultor autenticado ve accesos contextuales hacia /inicio y /diagnosticos/nuevo', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Hola, Elena Quispe/i)).toBeVisible();
    const inicioLinks = screen.getAllByRole('link', { name: /Ir a mi panel|Ir a mi inicio/i });
    expect(inicioLinks.some((el) => el.getAttribute('href') === '/inicio')).toBe(true);
    const newDiagLinks = screen.getAllByRole('link', { name: /Nuevo diagnóstico/i });
    expect(newDiagLinks.some((el) => el.getAttribute('href') === '/diagnosticos/nuevo')).toBe(true);
  });

  test('usuario administrador autenticado ve acceso directo hacia /admin y vista agricultor', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider client={client} initialUser={ADMIN_PROFILE}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Hola, Carlos Admin/i)).toBeVisible();
    const adminLinks = screen.getAllByRole('link', { name: /panel administrativo|panel admin/i });
    expect(adminLinks.some((el) => el.getAttribute('href') === '/admin')).toBe(true);
    expect(screen.getByRole('link', { name: /Vista agricultor/i })).toHaveAttribute('href', '/inicio');
  });

  test('controles interactivos de la landing (visor 3D, carrusel, pasos y guía flotante) funcionan y son accesibles', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider client={client}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    // Visor 3D del hero: cambiar estado a No concluyente
    fireEvent.click(screen.getByRole('button', { name: 'No concluyente' }));
    expect(screen.getByText(/Transparencia antes que adivinar/i)).toBeVisible();

    // Carrusel 3D de capacidades: avanzar a la siguiente tarjeta
    const nextCapBtn = screen.getByRole('button', { name: /Ver siguiente capacidad/i });
    fireEvent.click(nextCapBtn);
    expect(screen.getByRole('button', { name: /Ver Cola local sin señal/i })).toHaveAttribute(
      'aria-current',
      'true',
    );

    // Sección Cómo funciona: cambiar al paso 03
    fireEvent.click(screen.getByRole('button', { name: /Consulta orientación con citas/i }));
    expect(screen.getByText(/Recomendación versionada/i)).toBeVisible();

    // Guía rápida flotante: abrir y cerrar con Escape
    const guideBtn = screen.getByRole('button', { name: /Abrir guía rápida de foto/i });
    fireEvent.click(guideBtn);
    expect(screen.getByRole('dialog', { name: /¿Cómo tomar una buena foto\?/i })).toBeVisible();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: /¿Cómo tomar una buena foto\?/i }),
    ).not.toBeInTheDocument();
  });
});
