import { useState } from "react";
import ProductCard from "../components/ProductCard.jsx";
import { Field, Options } from "../components/ui.jsx";
import { PRODUCTS_DATA, NEED_LABELS, AUDIENCE_LABELS } from "../data/catalog.js";
import { Link, navigate } from "../router.jsx";
import { allItems, getProducts } from "../api/products.js";
import { useAsync } from "../utils/hooks.js";
import { emailError } from "../utils/validation.js";

export const BUDGETS = [["0-50", "Up to 50 EGP"], ["50-100", "50 - 100 EGP"], ["100-200", "100 - 200 EGP"], ["200-up", "Over 200 EGP"]];
const TILES = [["pain", "Everyday relief"], ["cold-flu", "Feel better sooner"], ["vitamins", "Daily support"], ["skin", "Protect and moisturize"], ["digestive", "Gentle on the stomach"], ["first-aid", "Be prepared at home"]];
const STEPS = [["Tell us what you need", "Pick who it's for, the health need and your budget."], ["Get matching products", "We match your answers with our over-the-counter range."], ["Save and ask a pharmacist", "Add products to your favorites and check with our pharmacist before you buy."]];

export default function Home() {
  const { data } = useAsync(() => getProducts(), []);
  const featured = data ? allItems(data.data).filter((p) => [1, 2, 8, 5].includes(p.id)) : PRODUCTS_DATA.filter((p) => [1, 2, 8, 5].includes(p.id));
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const find = (event) => {
    event.preventDefault();
    const params = new URLSearchParams([...new FormData(event.target)].filter(([, v]) => v));
    navigate(`/products?${params}`);
  };
  const subscribe = (event) => {
    event.preventDefault();
    const problem = emailError(email);
    setError(problem);
    setDone(!problem);
    if (!problem) setEmail("");
  };

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <p className="eyebrow">Your online pharmacy</p>
            <h1>Everyday health, <em>delivered</em> with care</h1>
            <p className="hero-lead">Tell us who it's for, what you need and your budget. Shifacare shows you the right over-the-counter products, and our pharmacists are here if you need advice.</p>
            <div className="hero-actions">
              <Link to="/product-finder" className="btn">Take the Product Finder quiz</Link>
              <Link to="/products" className="btn btn-outline">Browse all products</Link>
            </div>
          </div>
          <div className="hero-visual">
            <img className="hero-img hero-img-main" src="/images/product-5.svg" alt="" />
            <img className="hero-img hero-img-small" src="/images/product-2.svg" alt="Vitamin C effervescent tablets" />
          </div>
        </div>
      </section>

      <section className="finder-strip" aria-label="Find a product">
        <div className="container">
          <form className="finder-form" onSubmit={find}>
            <Field label="Who is it for?" as="select" name="audience"><option value="">Anyone</option><Options list={Object.entries(AUDIENCE_LABELS)} /></Field>
            <Field label="Health need" as="select" name="need"><option value="">Any need</option><Options list={Object.entries(NEED_LABELS)} /></Field>
            <Field label="Budget" as="select" name="budget"><option value="">Any budget</option><Options list={BUDGETS} /></Field>
            <button type="submit" className="btn">Show me products</button>
          </form>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <header className="section-head">
            <div><p className="eyebrow">Featured</p><h2>Popular this week</h2></div>
            <Link to="/products" className="link-more">View all products</Link>
          </header>
          <div className="product-grid">{featured.map((p) => <ProductCard key={p.id} product={p} headingLevel="h3" />)}</div>
        </div>
      </section>

      <section className="section section-mint-light">
        <div className="container">
          <header className="section-head section-head-center"><p className="eyebrow">Shop by need</p><h2>What are you looking for?</h2></header>
          <div className="category-grid">
            {TILES.map(([key, text]) => (
              <Link key={key} to={`/products?need=${key}`} className="category-tile"><div><h3>{NEED_LABELS[key]}</h3><span>{text}</span></div></Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <header className="section-head section-head-center"><p className="eyebrow">How it works</p><h2>Three simple steps</h2></header>
          <div className="steps-grid">
            {STEPS.map(([title, text], i) => <article className="step" key={title}><span className="step-number">{i + 1}</span><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </div>
      </section>

      <section className="newsletter">
        <div className="container">
          <h2>Get health tips and offers by email</h2>
          <p>One short email a month. No spam.</p>
          <form className="newsletter-form" onSubmit={subscribe} noValidate>
            <label htmlFor="newsletter-email" className="sr-only">Email address</label>
            <input type="email" id="newsletter-email" placeholder="you@example.com" value={email} aria-invalid={!!error}
              aria-describedby="newsletter-status"
              onChange={(e) => { setEmail(e.target.value); setDone(false); if (error) setError(emailError(e.target.value)); }} />
            <button type="submit" className="btn">Subscribe</button>
            <span id="newsletter-status" aria-live="polite" className={error ? "error" : "newsletter-done"}>{error || (done ? "Thank you for subscribing!" : "")}</span>
          </form>
        </div>
      </section>
    </>
  );
}
