import Link from "next/link";

export default function LegalPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#0b1830", color: "#eaf2ff", padding: "32px 20px", fontFamily: "Nunito Sans, sans-serif", lineHeight: 1.65 }}>
      <div style={{ maxWidth: 880, margin: "0 auto", background: "#12264a", borderRadius: 20, padding: "28px 32px", border: "1px solid #4d6f9e" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <h1 style={{ margin: 0, color: "#ffda46", fontFamily: "Anton, sans-serif" }}>
            NAGPUR PATANG LEAGUE — LEGAL, PRIVACY &amp; SAFETY
          </h1>
          <Link href="/" style={{ padding: "8px 14px", borderRadius: 10, background: "#ffca26", color: "#102348", fontWeight: 800, textDecoration: "none" }}>
            Back to Game
          </Link>
        </div>
        <p style={{ color: "#9ec5f0" }}>
          Developer &amp; Publisher: <strong>Tech Piyush Chafle</strong> • Drafted for pre-launch legal review.
        </p>

        <section style={{ background: "#2b1d12", border: "1px solid #ff9800", borderRadius: 12, padding: 16, marginBottom: 20 }}>
          <h2 style={{ marginTop: 0, color: "#ffd54f" }}>Real-World Kite Safety Warning (सुरक्षा सूचना / सुरक्षिततेचा इशारा)</h2>
          <p>
            <strong>English:</strong> Nagpur Patang League is purely digital entertainment. Never fly real kites near overhead electric wires, busy roads, railway lines, or unprotected rooftops. Never use glass-coated, synthetic, or metallic <em>manja</em>, which causes severe injuries to people and fatal harm to birds and animals.
          </p>
          <p>
            <strong>हिन्दी:</strong> नागपुर पतंग लीग केवल डिजिटल मनोरंजन है। बिजली के तारों, सड़कों, रेलवे लाइन या बिना मुंडेर की छतों के पास पतंग न उड़ाएं और कांच/धातु के मांझे का उपयोग न करें। पक्षियों की सुरक्षा का ध्यान रखें।
          </p>
          <p style={{ marginBottom: 0 }}>
            <strong>मराठी:</strong> नागपूर पतंग लीग हा केवळ डिजिटल मनोरंजनाचा खेळ आहे. विजेच्या तारा, रस्ते, रेल्वे मार्ग किंवा कठडा नसलेल्या गच्चीवर पतंग उडवू नका आणि काच किंवा धातूचा मांजा वापरू नका. पक्षी आणि प्राण्यांची काळजी घ्या.
          </p>
        </section>

        <h2>1. Free-to-Play Social Entertainment (Online Gaming Compliance)</h2>
        <p>
          Nagpur Patang League is a free-to-play social skill-and-entertainment game. It does <strong>not</strong> offer real-money wagering, betting, gambling, paid entry stakes, cash prizes, or redeemable financial rewards, aligning with the principles of the <em>Promotion and Regulation of Online Gaming Act, 2025</em>. No government endorsement or affiliation is implied.
        </p>

        <h2>2. Privacy Policy &amp; Indian DPDP Act 2023 / Rules 2025 Notice</h2>
        <ul>
          <li><strong>Data Collected:</strong> Account username, optional email (for sign-in/recovery), display name, character/kite customization JSON, match scores, and moderation reports. Passwords are stored strictly as salted scrypt hashes or managed by Supabase Auth.</li>
          <li><strong>Purpose &amp; Retention:</strong> Used solely to operate accounts, multiplayer rooms, leaderboards, and safety moderation. Guest tokens expire after 1 year; session cookies after 30 days.</li>
          <li><strong>User Rights:</strong> You may access, correct, or request deletion of your profile and associated customization data.</li>
          <li><strong>Children &amp; Parental Consent:</strong> Players under 18 require verifiable parental/guardian consent before creating persistent accounts; no behavioral ad tracking is performed.</li>
        </ul>

        <h2>3. Community Guidelines &amp; UGC Rules (English / हिन्दी / मराठी)</h2>
        <p>
          Respect all players. Offensive usernames, hate speech, threats, harassment, personal contact sharing (phone/email), impersonation, and abusive kite messages are prohibited and subject to automated filtering, reporting, and account suspension.
        </p>

        <h2>4. Copyright &amp; Third-Party Assets</h2>
        <p>
          Map data uses OpenStreetMap contributors (ODbL). Third-party audio references must only be used with valid rights/licenses; custom user-created parody designs are decorative and imply no endorsement.
        </p>

        <h2>5. Grievance &amp; Contact Information (To Be Supplied Before Public Launch)</h2>
        <p>
          <strong>Publisher:</strong> Tech Piyush Chafle<br />
          <strong>Grievance Officer / Support Email:</strong> <code>[CONFIGURE_BEFORE_LAUNCH: support@your-domain.example]</code><br />
          <strong>Registered Address:</strong> <code>[CONFIGURE_BEFORE_LAUNCH: Nagpur, Maharashtra, India]</code>
        </p>
        <p style={{ fontSize: 13, color: "#9ec5f0" }}>
          <em>Note: Have a qualified Indian legal professional review these notices before public commercial release.</em>
        </p>
      </div>
    </div>
  );
}
