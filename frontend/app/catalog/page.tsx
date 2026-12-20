'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type Brand = { _id: string; name: string; slug: string; isPrimary: boolean };
type Product = { _id: string; name: string; brandId: Brand | string; canonicalUrl: string; sourceUrl: string; description?: string; category: string; active: boolean };
type Competitor = { _id: string; enabled: boolean; brandId: Brand };

function Catalog() {
  const { token } = useAuth();
  const [brands, setBrands] = useState<Brand[]>([]); const [products, setProducts] = useState<Product[]>([]); const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const load = useCallback(async () => { if (!token) return; setBusy(true); setError(''); try { const responses = await Promise.all(['brands', 'products', 'competitors'].map((path) => fetch(`${API}/${path}`, { headers, credentials: 'include' }))); if (responses.some((response) => !response.ok)) throw new Error('Catalog data could not be loaded.'); const [b, p, c] = await Promise.all(responses.map((response) => response.json())); setBrands(b); setProducts(p); setCompetitors(c); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Catalog data could not be loaded.'); } finally { setBusy(false); } }, [token]);
  useEffect(() => { void load(); }, [load]);
  async function mutate(path: string, method: string, body?: unknown) { setMessage(''); setError(''); try { const response = await fetch(`${API}/${path}`, { method, headers, credentials: 'include', ...(body ? { body: JSON.stringify(body) } : {}) }); if (!response.ok) throw new Error((await response.json()).message ?? 'Update failed.'); setMessage('Catalog updated.'); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Update failed.'); } }
  async function addBrand(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const data = new FormData(event.currentTarget); await mutate('brands', 'POST', { name: String(data.get('name')), slug: String(data.get('slug')) }); event.currentTarget.reset(); }
  async function addProduct(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const data = new FormData(event.currentTarget); await mutate('products', 'POST', { brandId: String(data.get('brandId')), name: String(data.get('name')), canonicalUrl: String(data.get('canonicalUrl')), sourceUrl: String(data.get('sourceUrl')), category: String(data.get('category')), description: String(data.get('description') ?? '') }); event.currentTarget.reset(); }
  async function editBrand(brand: Brand) {
    const name = window.prompt('Brand name', brand.name)?.trim();
    if (!name) return;
    const slug = window.prompt('Brand slug', brand.slug)?.trim();
    if (!slug) return;
    await mutate(`brands/${brand._id}`, 'PATCH', { name, slug });
  }
  async function editProduct(product: Product) {
    const name = window.prompt('Product name', product.name)?.trim();
    if (!name) return;
    const canonicalUrl = window.prompt('Canonical URL', product.canonicalUrl)?.trim();
    if (!canonicalUrl) return;
    const sourceUrl = window.prompt('Evidence source URL', product.sourceUrl)?.trim();
    if (!sourceUrl) return;
    await mutate(`products/${product._id}`, 'PATCH', { name, canonicalUrl, sourceUrl, category: product.category });
  }
  return <main className="shell"><aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a><a className="active" href="/catalog">Catalog</a><a href="/users">User Management</a><a href="/audit">Audit log</a></nav></aside><section className="main"><header><div><p className="eyebrow">CONFIGURATION</p><h1>Brand &amp; product catalog</h1></div><button onClick={() => void load()} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button></header>{message && <p role="status">{message}</p>}{error && <p role="alert" className="form-error">{error}</p>}
    <h2>Brands</h2><form onSubmit={(event) => void addBrand(event)}><label>Name<input required minLength={2} name="name" /></label><label>Slug<input required minLength={2} name="slug" /></label><button>Add brand</button></form><div className="run-list">{brands.map((brand) => <article key={brand._id}><strong>{brand.name}</strong> · {brand.slug}<div className="actions"><button onClick={() => void editBrand(brand)}>Edit</button>{!brand.isPrimary && <button className="danger" onClick={() => void mutate(`brands/${brand._id}`, 'DELETE')}>Delete</button>}</div></article>)}</div>
    <h2>Competitors</h2><div className="run-list">{competitors.map((item) => <article key={item._id}>{item.brandId?.name ?? 'Brand'} <button onClick={() => void mutate(`competitors/${item._id}`, 'PATCH', { enabled: !item.enabled })}>{item.enabled ? 'Disable' : 'Enable'}</button><button onClick={() => void mutate(`competitors/${item._id}`, 'DELETE')}>Remove</button></article>)}</div><form onSubmit={(event) => { event.preventDefault(); const id = String(new FormData(event.currentTarget).get('brandId')); void mutate('competitors', 'POST', { brandId: id }); }}><label>Add competitor brand<select name="brandId" required>{brands.map((brand) => <option key={brand._id} value={brand._id}>{brand.name}</option>)}</select></label><button>Add competitor</button></form>
    <h2>Products</h2><form onSubmit={(event) => void addProduct(event)}><label>Brand<select name="brandId" required>{brands.map((brand) => <option key={brand._id} value={brand._id}>{brand.name}</option>)}</select></label><label>Name<input required name="name" minLength={2} /></label><label>Canonical URL<input required type="url" name="canonicalUrl" /></label><label>Source URL<input required type="url" name="sourceUrl" /></label><label>Category<input required name="category" defaultValue="hair_care" /></label><label>Description<input name="description" maxLength={4000} /></label><button>Add inactive product</button></form><div className="run-list">{products.map((product) => <article key={product._id}><strong>{product.name}</strong> · {product.category} · {product.active ? 'active' : 'inactive'}<p><a href={product.sourceUrl} target="_blank" rel="noreferrer">Evidence source</a></p><div className="actions"><button onClick={() => void editProduct(product)}>Edit</button><button onClick={() => void mutate(`products/${product._id}`, 'PATCH', { active: !product.active })}>{product.active ? 'Deactivate' : 'Activate'}</button><button className="danger" onClick={() => void mutate(`products/${product._id}`, 'DELETE')}>Delete</button></div></article>)}</div></section></main>;
}
export default function Page() { return <Protected><Catalog /></Protected>; }
