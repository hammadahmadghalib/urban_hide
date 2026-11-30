import { createHash, timingSafeEqual } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

const hash = (value) => createHash('sha256').update(value).digest();

function isAdmin(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return false;
  return timingSafeEqual(hash(header.slice(7)), hash(process.env.ADMIN_PASSWORD));
}

// Asal error sirf server logs mein jaye, user ko nahi
function fail(res, error) {
  console.error(error);
  return res.status(500).json({ error: 'Server error' });
}

export default async function handler(req, res) {
  // Sirf GET public hai. Baqi har request ke liye admin password zaroori hai.
  if (req.method !== 'GET') {
    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
      return res.status(503).json({ error: 'Admin access is not configured' });
    }
    if (!isAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
  }

  // GET: Load products
  if (req.method === 'GET') {
    try {
      const products = await sql`SELECT * FROM products ORDER BY id DESC`;
      const settings = await sql`SELECT * FROM settings WHERE id = 1`;
      
      const formattedProducts = products.map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        price: Number(p.price),
        oldPrice: p.old_price ? Number(p.old_price) : null,
        image: p.image,
        description: p.description,
        sizes: p.sizes || [],
        featured: p.featured,
        inStock: p.in_stock,
        badge: p.badge
      }));

      const formattedSettings = {
        whatsappNumber: settings[0].whatsapp_number,
        phoneDisplay: settings[0].phone_display,
        address: settings[0].address,
        currency: settings[0].currency,
        currencySymbol: settings[0].currency_symbol
      };

      return res.status(200).json({ products: formattedProducts, settings: formattedSettings });
    } catch (error) {
      return fail(res, error);
    }
  }

  // POST: Add or Edit product
  if (req.method === 'POST') {
    try {
      const p = req.body;
      await sql`
        INSERT INTO products (id, name, category, price, old_price, image, description, sizes, featured, in_stock, badge)
        VALUES (${p.id}, ${p.name}, ${p.category}, ${p.price}, ${p.oldPrice || null}, ${p.image}, ${p.description}, ${p.sizes}, ${p.featured}, ${p.inStock}, ${p.badge || null})
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name, category = EXCLUDED.category, price = EXCLUDED.price, 
          old_price = EXCLUDED.old_price, image = EXCLUDED.image, description = EXCLUDED.description,
          sizes = EXCLUDED.sizes, featured = EXCLUDED.featured, in_stock = EXCLUDED.in_stock, badge = EXCLUDED.badge;
      `;
      return res.status(200).json({ success: true });
    } catch (error) {
      return fail(res, error);
    }
  }

    // PUT: Update Store Settings
  if (req.method === 'PUT') {
    try {
      const s = req.body;
      await sql`
        UPDATE settings 
        SET whatsapp_number = ${s.whatsappNumber}, 
            phone_display = ${s.phoneDisplay}, 
            address = ${s.address}, 
            currency = ${s.currency}, 
            currency_symbol = ${s.currencySymbol}
        WHERE id = 1;
      `;
      return res.status(200).json({ success: true });
    } catch (error) {
      return fail(res, error);
    }
  }

  // DELETE: Remove product
  if (req.method === 'DELETE') {
    try {
      const { id } = req.query;
      if (!id) return res.status(400).json({ error: "ID required" });
      await sql`DELETE FROM products WHERE id = ${id}`;
      return res.status(200).json({ success: true });
    } catch (error) {
      return fail(res, error);
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}