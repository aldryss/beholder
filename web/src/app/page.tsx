import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>Should you grade this card? Know before you pay.</h1>
      <p className="muted">
        Two photos. Slabsense measures centering against PSA, BGS, CGC and SGC standards, checks corners and edges, and turns your sold prices into an
        expected gain per company and service tier — including the chance you lose money.
      </p>
      <div className="row" style={{ margin: "24px 0" }}>
        <Link href="/register" className="button">
          3 free analyses
        </Link>
      </div>
      <div className="grid">
        <div className="card"><strong>Measured centering</strong><p className="small muted">Border widths in millimetres, front and back, compared to each grader&apos;s thresholds.</p></div>
        <div className="card"><strong>Expected value, not hype</strong><p className="small muted">Fees, shipping and marketplace fees included. Probability of loss shown.</p></div>
        <div className="card"><strong>Batch planner</strong><p className="small muted">Share one shipment across a box of cards and see which ones earn their spot.</p></div>
        <div className="card"><strong>Gets better with you</strong><p className="small muted">Record the grade you got back: prediction accuracy is tracked openly.</p></div>
      </div>
      <p className="small muted" style={{ marginTop: 24 }}>
        Slabsense provides estimates, not guarantees. Grading is done by humans at each company; surface defects are hard to see on photos.
      </p>
    </>
  );
}
