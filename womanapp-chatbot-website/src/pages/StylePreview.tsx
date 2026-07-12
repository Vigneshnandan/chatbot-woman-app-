import {
  Smile, Bell, Settings, User, Home, Search, Star,
  Copy, Flag, RefreshCw, Send, Download,
} from 'lucide-react'
import { Button, Card, Avatar, Spinner, Badge } from '../components/ui'

const brandSteps = [
  { name: 'brand.50', hex: '#fef2f4' },
  { name: 'brand.100', hex: '#fde6ea' },
  { name: 'brand.200', hex: '#fbd0da' },
  { name: 'brand.300', hex: '#f8a9bc' },
  { name: 'brand.400', hex: '#f47a98' },
  { name: 'brand.500', hex: '#ef476f' },
  { name: 'brand.600', hex: '#d6335a' },
  { name: 'brand.700', hex: '#b32346' },
  { name: 'brand.800', hex: '#96203d' },
  { name: 'brand.900', hex: '#7d1f37' },
]

const semanticTokens = [
  { name: 'primary', hex: '#ef476f' },
  { name: 'primary-hover', hex: '#d6335a' },
  { name: 'surface', hex: '#ffffff' },
  { name: 'surface-alt', hex: '#fef2f4' },
  { name: 'border', hex: '#e5e7eb' },
  { name: 'danger', hex: '#dc2626' },
]

const typeScale = [
  { name: 'xs', size: '0.75rem', cls: 'text-xs' },
  { name: 'sm', size: '0.875rem', cls: 'text-sm' },
  { name: 'base', size: '1rem', cls: 'text-base' },
  { name: 'lg', size: '1.125rem', cls: 'text-lg' },
  { name: 'xl', size: '1.25rem', cls: 'text-xl' },
  { name: '2xl', size: '1.5rem', cls: 'text-2xl' },
  { name: '3xl', size: '1.875rem', cls: 'text-3xl' },
  { name: '4xl', size: '2.25rem', cls: 'text-4xl' },
]

const shadowScale = [
  { name: 'shadow-sm — subtle card', cls: 'shadow-sm' },
  { name: 'shadow-md — floating element', cls: 'shadow-md' },
  { name: 'shadow-lg — elevated panel', cls: 'shadow-lg' },
  { name: 'shadow-xl — modal/dialog', cls: 'shadow-xl' },
]

function Swatch({ hex, name }: { hex: string; name: string }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-10 w-10 shrink-0 rounded-md border border-border"
        style={{ backgroundColor: hex }}
      />
      <div>
        <p className="text-sm font-medium text-text">{name}</p>
        <p className="text-xs text-text-muted">{hex}</p>
      </div>
    </div>
  )
}

export function StylePreview() {
  return (
    <div className="mx-auto max-w-3xl space-y-12 p-8 font-sans">
      <h1 className="text-3xl font-bold text-text">Design System Preview</h1>

      {/* Brand color scale */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Brand Color Scale</h2>
        <div className="grid grid-cols-5 gap-4">
          {brandSteps.map((s) => (
            <Swatch key={s.name} {...s} />
          ))}
        </div>
      </section>

      {/* Semantic tokens */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Semantic Tokens</h2>
        <div className="grid grid-cols-3 gap-4">
          {semanticTokens.map((s) => (
            <Swatch key={s.name} hex={s.hex} name={s.name} />
          ))}
        </div>
      </section>

      {/* Typography */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Typography (Inter)</h2>
        <div className="space-y-3">
          {typeScale.map((t) => (
            <div key={t.name} className="flex items-baseline gap-4">
              <span className="w-16 shrink-0 text-xs text-text-muted">{t.name}</span>
              <span className={`${t.cls} text-text`}>
                The quick brown fox jumps over the lazy dog
              </span>
              <span className="ml-auto text-xs text-text-muted">{t.size}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Shadow scale */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Shadow Scale</h2>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {shadowScale.map((s) => (
            <div
              key={s.name}
              className={`rounded-xl border border-border bg-surface p-5 ${s.cls}`}
            >
              <p className="text-sm font-medium text-text">{s.name}</p>
              <p className="mt-1 text-xs text-text-muted">
                Interactive elements use shadows to signal elevation above the page
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Icons */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Icons (lucide-react)</h2>
        <div className="space-y-3">
          <div>
            <p className="mb-2 text-sm font-medium text-text">16px — inline / action icons</p>
            <div className="flex flex-wrap items-center gap-3 text-text-muted">
              <Copy className="h-4 w-4" />
              <Flag className="h-4 w-4" />
              <RefreshCw className="h-4 w-4" />
              <Smile className="h-4 w-4" />
              <Star className="h-4 w-4" />
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-text">20px — button / header icons</p>
            <div className="flex flex-wrap items-center gap-3 text-text-muted">
              <Send className="h-5 w-5" />
              <Download className="h-5 w-5" />
              <Search className="h-5 w-5" />
              <Bell className="h-5 w-5" />
              <Settings className="h-5 w-5" />
              <User className="h-5 w-5" />
              <Home className="h-5 w-5" />
            </div>
          </div>
        </div>
      </section>

      {/* Button */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Button</h2>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" size="sm">Small</Button>
            <Button variant="primary" size="md">Medium</Button>
            <Button variant="primary" size="lg">Large</Button>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" disabled>Disabled</Button>
            <Button variant="secondary" disabled>Disabled</Button>
            <Button variant="ghost" disabled>Disabled</Button>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" loading>Loading</Button>
            <Button variant="secondary" loading>Loading</Button>
            <Button variant="ghost" loading>Loading</Button>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">
              <Star className="h-4 w-4" />
              With Icon
            </Button>
            <Button variant="secondary">
              <Settings className="h-4 w-4" />
              Settings
            </Button>
          </div>
        </div>
      </section>

      {/* Card */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Card</h2>
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <h3 className="mb-2 text-lg font-semibold text-text">Card Title</h3>
            <p className="text-sm text-text-muted">
              This is a card with some content inside.
            </p>
          </Card>
          <Card className="bg-surface-alt">
            <h3 className="mb-2 text-lg font-semibold text-text">Alt Card</h3>
            <p className="text-sm text-text-muted">
              This card uses the surface-alt background.
            </p>
          </Card>
        </div>
      </section>

      {/* Avatar */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Avatar</h2>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar initials="JD" size="sm" />
          <Avatar initials="JD" size="md" />
          <Avatar initials="JD" size="lg" />
          <Avatar src="https://i.pravatar.cc/150?u=test" alt="User" size="md" />
          <Avatar size="md" />
        </div>
      </section>

      {/* Spinner */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Spinner</h2>
        <div className="flex flex-wrap items-center gap-4">
          <Spinner size="sm" />
          <Spinner size="md" />
          <Spinner size="lg" />
        </div>
      </section>

      {/* Badge */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Badge</h2>
        <div className="flex flex-wrap gap-3">
          <Badge variant="default">Default</Badge>
          <Badge variant="success">Success</Badge>
          <Badge variant="warning">Warning</Badge>
          <Badge variant="danger">Danger</Badge>
        </div>
      </section>
    </div>
  )
}
