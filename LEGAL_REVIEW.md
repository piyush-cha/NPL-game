# LEGAL_REVIEW.md — Pre-Launch Compliance Checklist (Tech Piyush Chafle)

> **Disclaimer:** This document summarizes engineering compliance measures implemented in `/legal` and the codebase. It does **not** constitute formal legal advice. Have a qualified Indian advocate review all policies before public launch.

## 1. Indian Digital Personal Data Protection Act, 2023 (DPDP Act) & DPDP Rules, 2025
- **Notice & Minimization**: `/legal` discloses data collected (username, optional email, customization JSON, scores, reports), purpose, retention, and user rights (access, correction, erasure). Date of birth is not collected unnecessarily.
- **Children's Data**: Notice states players under 18 require verifiable parental/guardian consent; no behavioral advertising or targeted tracking is implemented.
- **Grievance Officer**: Placeholder fields in `/legal` (`[CONFIGURE_BEFORE_LAUNCH: ...]`) must be filled with Tech Piyush Chafle's official support email and address prior to launch.

## 2. Promotion and Regulation of Online Gaming Act, 2025
- **Free-to-Play Social Entertainment**: Zero real-money wagering, cash entry fees, betting, or redeemable financial prizes. Progression points/coins are strictly cosmetic/in-game.
- **Safety Warnings**: Multilingual (English, Hindi, Marathi) warnings in `/legal` and How to Play against flying real kites near electric wires, roads, railways, or using glass-coated/metallic manja.

## 3. Third-Party Assets & Audio Licensing (`BLOCKED` for Public Distribution)
- `public/audio/makar-sankranti.mp3` and the 12 clips in `public/audio/memes/` were added for local development testing. Before public commercial distribution, replace or verify written redistribution rights for every audio file.
- OpenStreetMap tiles/data (`public/manewada.json`) require visible ODbL attribution (present in HUD and MapView).
