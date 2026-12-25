-- The fictional companies shown by the frontend. Keep in step with
-- frontend/src/lib/data/mock/prospects.ts.
INSERT INTO companies (slug, name, website, is_sample) VALUES
    ('halvorsen-cold-chain', 'Halvorsen Cold Chain', 'halvorsen-cold-chain.example', true),
    ('tessaline-medical', 'Tessaline Medical Components', 'tessaline-medical.example', true),
    ('brackwater-packaging', 'Brackwater Packaging', 'brackwater-packaging.example', true),
    ('ironvale-fabrication', 'Ironvale Fabrication', 'ironvale-fabrication.example', true),
    ('meridell-foods', 'Meridell Foods', 'meridell-foods.example', true),
    ('cobaltine-software', 'Cobaltine Software', 'cobaltine-software.example', true),
    ('summerfold-dental', 'Summerfold Dental Partners', 'summerfold-dental.example', true),
    ('quarrystone-aggregates', 'Quarrystone Aggregates', 'quarrystone-aggregates.example', true),
    ('larkmoor-hospitality', 'Larkmoor Hospitality', 'larkmoor-hospitality.example', true),
    ('fennimore-environmental', 'Fennimore Environmental', 'fennimore-environmental.example', true)
ON CONFLICT (slug) DO NOTHING;
