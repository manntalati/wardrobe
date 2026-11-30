INSERT INTO categories (category_id, name) VALUES
  ('tops',        'Tops'),
  ('bottoms',     'Bottoms'),
  ('dresses',     'Dresses'),
  ('outerwear',   'Outerwear'),
  ('shoes',       'Shoes'),
  ('accessories', 'Accessories')
ON CONFLICT (category_id) DO NOTHING;
