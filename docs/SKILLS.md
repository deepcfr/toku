# Installed Agent Skills (`SKILLS.md`)

Inventory of custom and installed skills available globally in `/Users/deep/.gemini/config/skills/` (shared with T3 Code's Antigravity provider config).

---

## 1. Diagramming & Architecture

| Skill           | Focus                                                                                                                                                              | Source                   |
| :-------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------- |
| `stack-diagram` | Cloud/system architecture, infra topology, and tech-stack diagrams with real brand logos, grouped containers, and orthogonal connectors (HTML, PNG, or React/TSX). | `caru-ini/stack-diagram` |

---

## 2. SVG Creation, Icons & Animation

| Skill                                     | Focus                                                                                                            | Source                                       |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------- | :------------------------------------------- |
| `create-svg-illustrations`                | Accessible, crisp SVG diagrams and technical illustrations with portable sizing and validation.                  | Pre-installed                                |
| `SVG Logo Designer` (`svg-logo-designer`) | Minimal geometric brand marks, logotypes, and multi-layout vector concepts.                                      | `rknall/claude-skills`                       |
| `svg-animation`                           | Stroke `dashoffset` draw-on effects, path morphing, motion paths, and gradients/filters via CSS, SMIL, and GSAP. | `iart-ai/web-animation-skills`               |
| `svg-animations`                          | Handcrafted inline SVG motion, spinners, morphs, masks, and micro-interactions.                                  | `supermemoryai/skills`                       |
| `svg-character-animation`                 | Rigged character animation via GSAP, CSS transforms, Remotion frames, and browser previews.                      | `openmontageinc/openmontage`                 |
| `svg-character-animator`                  | State-machine SVG character/mascot morphing with idle motion and Swift/iOS export support.                       | Pre-installed                                |
| `svg-icon-generator`                      | Visual-content custom SVG icon generation.                                                                       | `jeremylongshore/tons-of-skills-marketplace` |
| `icon-set-generator`                      | Unified multi-icon packs enforcing consistent stroke weight, corner radii, and density.                          | Pre-installed                                |
| `svg-assembly-animator`                   | Part-assembly SVG motion sequences with 30fps transparent frame-sequence export (`c208a607`).                    | `vibe-motion/skills`                         |
| `isometric-art-direction`                 | Isometric angle (`45deg/30deg`), lighting, palette, and scale consistency rules.                                 | Pre-installed                                |
| `isometric-animation`                     | Choreographed animation loops for isometric vector assemblies.                                                   | Pre-installed                                |

---

## 3. Web UI, Layout & Component Engineering

| Skill                   | Focus                                                                         | Source                           |
| :---------------------- | :---------------------------------------------------------------------------- | :------------------------------- |
| `frontend-design`       | Intentional editorial/visual direction avoiding templated defaults.           | Pre-installed                    |
| `emil-design-eng`       | Tactile UI micro-interactions, motion physics, and detail polish.             | Pre-installed                    |
| `atharva-design`        | Minimal light-mode editorial UI taste layer (`#FAFAFA`/`#FFFFFF` + Tailwind). | `atharvamhaske/atharva-dotfiles` |
| `landing-page`          | Landing page narrative pacing, section hierarchy, and CTA structure.          | Pre-installed                    |
| `shadcn`                | Base UI / shadcn component composition, variants, and CLI conventions.        | Pre-installed                    |
| `web-design-guidelines` | UI audit for accessibility, contrast, semantic HTML, and interaction hygiene. | Pre-installed                    |
| `anatomy`               | UI component anatomy and visual breakdown.                                    | Pre-installed                    |

---

## 4. T3 Code Orchestration, Engineering & Writing (`~/.agents/library/`)

Curated skills stored in `/Users/deep/.agents/library/` and managed via `/Users/deep/.local/bin/skills` (`skills list`, `skills add <name>`, `skills rm <name>`, `skills global add|rm <name>`). Project-linked skills mount into `.agents/skills/` and stay ignored via `.git/info/exclude`.

| Skill                                | Scope            | Focus                                                                                | Source                           |
| :----------------------------------- | :--------------- | :----------------------------------------------------------------------------------- | :------------------------------- |
| `captain`                            | Global           | T3 Code Project Captain / Chief of Staff orchestrator over worktree delegates & PRs. | `atharvamhaske/atharva-dotfiles` |
| `diagnosing-bugs`                    | Global           | Hypothesis-driven bug investigation and root-cause verification loop.                | `atharvamhaske/atharva-dotfiles` |
| `feynman`                            | Global           | Explain complex technical systems from first principles with concrete mental models. | `atharvamhaske/atharva-dotfiles` |
| `unslop`                             | Global           | Strip AI writing patterns, filler prose, hedges, and em-dashes.                      | `atharvamhaske/atharva-dotfiles` |
| `codebase-design`                    | `toku` (project) | Deep module design, narrow interfaces, and design-it-twice architecture checks.      | `atharvamhaske/atharva-dotfiles` |
| `blast-radius`                       | `toku` (project) | Dependency and impact-radius trace before risky edits or refactors.                  | `atharvamhaske/atharva-dotfiles` |
| `interrogate`                        | `toku` (project) | Multi-model adversarial design and code review before shipping.                      | `atharvamhaske/atharva-dotfiles` |
| `thermo-nuclear-review`              | `toku` (project) | Exhaustive pre-PR/ship verification and edge-case code audit.                        | `atharvamhaske/atharva-dotfiles` |
| `thermo-nuclear-code-quality-review` | `toku` (project) | Strict code-quality, modularity, and complexity review pass.                         | `atharvamhaske/atharva-dotfiles` |
| `tdd`                                | `toku` (project) | Red-green-refactor test-first implementation workflow.                               | `atharvamhaske/atharva-dotfiles` |
| `teach`                              | Library          | Guided step-by-step teaching mode for learning internals while building.             | `atharvamhaske/atharva-dotfiles` |
| `deep-explainer`                     | Library          | Structured end-to-end subsystem explainer generator.                                 | `atharvamhaske/atharva-dotfiles` |
| `improve-codebase-architecture`      | Library          | Architecture cleanup audit with visual HTML report output.                           | `atharvamhaske/atharva-dotfiles` |
| `technical-writing`                  | Library          | Concise developer documentation, RFCs, and README structure.                         | `atharvamhaske/atharva-dotfiles` |
