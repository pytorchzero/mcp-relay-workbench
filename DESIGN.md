# MCP Relay — Dark DevOps Workbench Design System

## 1. Visual Aesthetic & Philosophy
Precision dark infrastructure workbench inspired by Linear, Vercel, Warp, and Raycast. Calm, surgical, high-contrast desktop developer interface engineered for deploying local Model Context Protocol (MCP) servers to remote Linux nodes, managing multi-server SSH/Gateway credentials, bootstrapping remote agents, and inspecting live tool runtimes.

## 2. Surface Layering (No Heavy Shadows)
Hierarchy is built strictly through disciplined dark obsidian tonal shifts and 1px hairline dividers:
- **Sidebar & Top Chrome (`#0B0D12`)**: Deepest obsidian slate framing the navigation rail and command header.
- **Main Canvas (`#11131A`)**: Primary workspace canvas for subpage content.
- **Cards & Form Panels (`#171A23`)**: Raised surface for upload zones, server cards, metric cards, and configuration groups.
- **Elevated / Active Row / Popover (`#1F2430`)**: Crisp interactive hover, active nav pill, selected server item, and dropdowns.
- **Inset Terminal & Code Slots (`#080A0E`)**: Deepest recessed surface for live deployment logs, bash bootstrap scripts, JSON configs, and tool outputs.

## 3. Borders & Focus Rings
- Primary structural hairlines: `1px solid rgba(255, 255, 255, 0.08)`.
- Subtle internal dividers: `1px solid rgba(255, 255, 255, 0.05)`.
- Active / hover border emphasis: `1px solid rgba(34, 211, 238, 0.35)`.
- Focus ring: `0 0 0 2px rgba(34, 211, 238, 0.25)`.

## 4. Color System & Accents
- **Primary Accent (Customizable in Settings)**: Electric Cyan `#22D3EE` (hover `#38E0FA`, dark text on primary `#061318`, soft tint `rgba(34, 211, 238, 0.12)`).
  - Additional built-in accent presets switchable at runtime: Cobalt Blue `#3B82F6`, Rose Magenta `#D92672`, Emerald `#10B981`, Amber `#F59E0B`.
- **Text Hierarchy**:
  - Primary Text: `#F1F5F9`
  - Secondary Text: `#94A3B8`
  - Muted / Meta Text: `#64748B`
- **Semantic Status Tokens**:
  - Online / Agent Ready / Running: Emerald `#10B981` (tint `rgba(16, 185, 129, 0.14)`)
  - Deploying / Bare Server / Warning: Amber `#F59E0B` (tint `rgba(245, 158, 11, 0.14)`)
  - Offline / Error / Stopped: Rose `#F43F5E` (tint `rgba(244, 63, 94, 0.14)`)
  - Protocol / Bridge Tag (`stdio -> HTTP`, `SSE`, `MCP`): Violet `#A78BFA` (tint `rgba(167, 139, 250, 0.14)`)

## 5. Typography & Density
- **Headlines & UI Chrome**: `Geist`, medium/semibold (500–600), crisp tight tracking (`-0.015em`).
- **Body & Chinese UI Copy**: `Inter`, `'PingFang SC'`, `'Microsoft YaHei'`, 13px–14px, line-height `1.5`.
- **Technical Data & Code**: `JetBrains Mono`, 11.5px–12.5px, tabular numerals (`font-variant-numeric: tabular-nums`) for IP addresses, ports, RTT latency, CPU/RAM metrics, tokens, shell commands, and JSON payloads.
- **Corner Radius**: `8px` (`ROUND_EIGHT`) for cards/panels, `6px` for buttons/inputs, `9999px` for status pills.
- **Icons**: Crisp 1.5px stroke minimalist icons (Material Symbols Outlined / inline SVG).

## 6. Layout Anatomy
- Fixed collapsible left sidebar rail (`236px` expanded / `64px` collapsed) with workspace sections, extensible plugin slot, and cluster status summary footer.
- Sticky `52px` top command bar with breadcrumb, active target server switcher, `Ctrl+K` command palette trigger, Live/Mock mode badge, and quick actions.
- Scrollable main subpage canvas with generous horizontal breathing room and clean grid gutters (`16px`).
- Dockable/collapsible bottom console drawer (`220px` expanded / `34px` collapsed) displaying streaming deployment logs, transfer queue, and connection diagnostics across all subpages.
