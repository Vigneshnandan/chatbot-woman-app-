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
  { name: 'primary', hex: '#ef476f', class: 'bg-primary' },
  { name: 'primary-hover', hex: '#d6335a', class: 'bg-primary-hover' },
  { name: 'surface', hex: '#ffffff', class: 'bg-surface', border: true },
  { name: 'surface-alt', hex: '#fef2f4', class: 'bg-surface-alt' },
  { name: 'border', hex: '#e5e7eb', class: 'bg-border' },
  { name: 'danger', hex: '#dc2626', class: 'bg-danger' },
]

function Swatch({ hex, name }: { hex: string; name: string }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-10 w-10 rounded-md border border-border shrink-0"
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
    <div className="mx-auto max-w-3xl space-y-12 p-8">
      <h1 className="text-3xl font-bold text-text">Design System Preview</h1>

      {/* Brand color scale */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">
          Brand Color Scale
        </h2>
        <div className="grid grid-cols-5 gap-4">
          {brandSteps.map((s) => (
            <Swatch key={s.name} {...s} />
          ))}
        </div>
      </section>

      {/* Semantic tokens */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">
          Semantic Tokens
        </h2>
        <div className="grid grid-cols-3 gap-4">
          {semanticTokens.map((s) => (
            <Swatch key={s.name} hex={s.hex} name={s.name} />
          ))}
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
        </div>
      </section>

      {/* Card */}
      <section>
        <h2 className="mb-4 text-xl font-semibold text-text">Card</h2>
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <h3 className="mb-2 text-lg font-semibold text-text">
              Card Title
            </h3>
            <p className="text-sm text-text-muted">
              This is a card with some content inside.
            </p>
          </Card>
          <Card className="bg-surface-alt">
            <h3 className="mb-2 text-lg font-semibold text-text">
              Alt Card
            </h3>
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
          <Avatar
            src="https://i.pravatar.cc/150?u=test"
            alt="User"
            size="md"
          />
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
