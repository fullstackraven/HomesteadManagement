import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

export function DisclosureSummary({ children }: { children: ReactNode }) {
  return <summary className="disclosure-summary"><span>{children}</span><ChevronDown size={18} aria-hidden="true" /></summary>
}
