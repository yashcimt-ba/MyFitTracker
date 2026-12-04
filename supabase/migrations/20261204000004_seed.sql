-- MyFit Tracker – reference/seed data.
-- Seed foods and exercises are flagged is_seed = true and shown with a "Sample" badge in the UI.
-- Nutrition values are approximate averages for typical home-style preparation; edit as needed.
-- No user logs are seeded: dashboards and reports only ever use data the user actually logged.

insert into public.food_categories (name, sort) values
  ('Cereals & Grains', 1), ('Breads & Rotis', 2), ('Pulses & Legumes', 3), ('Vegetables', 4),
  ('Fruits', 5), ('Dairy', 6), ('Eggs, Meat & Fish', 7), ('Nuts & Seeds', 8),
  ('Indian Dishes', 9), ('Snacks', 10), ('Beverages', 11), ('Sweets', 12),
  ('Fats & Oils', 13), ('Supplements', 14), ('Other', 99)
on conflict (name) do nothing;

insert into public.exercise_categories (name, sort) values
  ('Upper Body', 1), ('Lower Body', 2), ('Leg Day', 3), ('Cardio', 4)
on conflict (name) do nothing;

insert into public.exercises (category_id, name, kcal_per_min, is_step_based, is_seed)
select c.id, e.name, e.kcal, e.step_based, true
from (values
  ('Upper Body', 'Push-ups', 7.0, false),
  ('Upper Body', 'Bench Press', 5.5, false),
  ('Upper Body', 'Shoulder Press', 5.0, false),
  ('Upper Body', 'Pull-ups', 8.0, false),
  ('Upper Body', 'Lat Pulldown', 5.0, false),
  ('Upper Body', 'Bicep Curls', 4.0, false),
  ('Upper Body', 'Tricep Dips', 5.5, false),
  ('Lower Body', 'Glute Bridge', 4.5, false),
  ('Lower Body', 'Hip Thrust', 5.0, false),
  ('Lower Body', 'Calf Raises', 4.0, false),
  ('Lower Body', 'Hamstring Curl', 4.5, false),
  ('Leg Day', 'Squats', 6.5, false),
  ('Leg Day', 'Deadlifts', 7.0, false),
  ('Leg Day', 'Leg Press', 5.5, false),
  ('Leg Day', 'Walking Lunges', 6.0, false),
  ('Leg Day', 'Leg Extension', 4.5, false),
  ('Cardio', 'Brisk Walking', 4.5, true),
  ('Cardio', 'Running', 11.0, true),
  ('Cardio', 'Treadmill Walk', 5.0, true),
  ('Cardio', 'Cycling', 8.0, false),
  ('Cardio', 'Skipping Rope', 12.0, false),
  ('Cardio', 'Swimming', 9.0, false),
  ('Cardio', 'Elliptical', 7.5, false)
) as e(cat, name, kcal, step_based)
join public.exercise_categories c on c.name = e.cat
on conflict do nothing;

insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories, protein_g, carbs_g, fat_g, fibre_g, is_seed, created_by)
select null, f.name, c.id, f.size, f.unit, f.kcal, f.p, f.c, f.fat, f.fi, true, null
from (values
  ('Chapati / Roti (whole wheat)', 'Breads & Rotis', 1, 'piece', 104, 3.1, 18.0, 2.4, 2.7),
  ('Aloo Paratha', 'Breads & Rotis', 1, 'piece', 260, 6.0, 36.0, 10.0, 4.0),
  ('Plain Dosa', 'Breads & Rotis', 1, 'piece', 133, 3.9, 19.0, 4.5, 1.0),
  ('Idli', 'Breads & Rotis', 1, 'piece', 58, 2.0, 12.0, 0.4, 0.6),
  ('White Rice (cooked)', 'Cereals & Grains', 1, 'cup', 205, 4.3, 44.5, 0.4, 0.6),
  ('Brown Rice (cooked)', 'Cereals & Grains', 1, 'cup', 216, 5.0, 45.0, 1.8, 3.5),
  ('Rolled Oats (dry)', 'Cereals & Grains', 40, 'g', 152, 5.3, 27.0, 2.7, 4.0),
  ('Poha', 'Indian Dishes', 1, 'plate', 250, 5.0, 40.0, 7.5, 2.0),
  ('Upma', 'Indian Dishes', 1, 'bowl', 230, 6.0, 34.0, 8.0, 3.0),
  ('Dal Tadka (toor)', 'Pulses & Legumes', 1, 'katori', 180, 9.0, 22.0, 6.0, 5.0),
  ('Rajma Curry', 'Pulses & Legumes', 1, 'bowl', 210, 9.0, 28.0, 7.0, 7.0),
  ('Chole (chickpea curry)', 'Pulses & Legumes', 1, 'bowl', 240, 10.0, 32.0, 8.0, 9.0),
  ('Moong Sprouts (raw)', 'Pulses & Legumes', 100, 'g', 30, 3.0, 6.0, 0.2, 1.8),
  ('Mixed Vegetable Sabzi', 'Vegetables', 1, 'katori', 120, 3.0, 12.0, 7.0, 4.0),
  ('Palak Paneer', 'Indian Dishes', 1, 'bowl', 280, 14.0, 10.0, 20.0, 4.0),
  ('Paneer', 'Dairy', 100, 'g', 265, 18.3, 1.2, 20.8, 0),
  ('Curd / Dahi', 'Dairy', 100, 'g', 61, 3.5, 4.7, 3.3, 0),
  ('Toned Milk', 'Dairy', 250, 'ml', 145, 7.5, 11.8, 7.5, 0),
  ('Buttermilk / Chaas', 'Beverages', 1, 'glass', 40, 2.4, 3.5, 1.5, 0),
  ('Masala Chai (with milk & sugar)', 'Beverages', 1, 'cup', 80, 2.5, 12.0, 2.5, 0),
  ('Boiled Egg', 'Eggs, Meat & Fish', 1, 'piece', 78, 6.3, 0.6, 5.3, 0),
  ('Chicken Breast (cooked)', 'Eggs, Meat & Fish', 100, 'g', 165, 31.0, 0, 3.6, 0),
  ('Fish Curry', 'Eggs, Meat & Fish', 1, 'bowl', 220, 20.0, 6.0, 12.0, 1.0),
  ('Banana', 'Fruits', 1, 'piece', 105, 1.3, 27.0, 0.4, 3.1),
  ('Apple', 'Fruits', 1, 'piece', 95, 0.5, 25.0, 0.3, 4.4),
  ('Almonds', 'Nuts & Seeds', 10, 'piece', 70, 2.5, 2.6, 6.0, 1.5),
  ('Roasted Peanuts', 'Nuts & Seeds', 30, 'g', 170, 7.8, 4.6, 14.6, 2.4),
  ('Samosa', 'Snacks', 1, 'piece', 260, 4.5, 30.0, 14.0, 2.5),
  ('Ghee', 'Fats & Oils', 1, 'tsp', 45, 0, 0, 5.0, 0),
  ('Whey Protein', 'Supplements', 1, 'scoop', 120, 24.0, 3.0, 1.5, 0),
  ('Gulab Jamun', 'Sweets', 1, 'piece', 150, 2.0, 25.0, 5.0, 0.3)
) as f(name, cat, size, unit, kcal, p, c, fat, fi)
join public.food_categories c on c.name = f.cat
on conflict do nothing;
