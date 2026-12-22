// Every council Keel is likely to deal with, at its real main office: the 32 London boroughs and the City, the councils
// around London, and a few further off that have been in touch. Where each sits comes from its office's postcode in the
// ONS Postcode Directory (February 2026), so the map shows councils where they are, not the middle of their area.
//
// `domains` are the email domains that belong to the council: they say which council an email is from or to, whatever a
// contact's record says ("lbhf.gov.uk" is Hammersmith & Fulham, "rbwm.gov.uk" is Windsor & Maidenhead).
//
// Contains OS data (c) Crown copyright and database right 2026. Contains Royal Mail data (c) Royal Mail copyright and
// database right 2026. Source: Office for National Statistics licensed under the Open Government Licence v3.0.

export interface Council {
  name: string;
  /** null for a London borough */
  county: string | null;
  /** the main office, and its postcode */
  office: string;
  postcode: string;
  lat: number;
  lng: number;
  domains: string[];
}

const c = (name: string, county: string | null, office: string, postcode: string, lat: number, lng: number, domains: string): Council =>
  ({ name, county, office, postcode, lat, lng, domains: domains.split(' ') });

export const COUNCILS: Council[] = [
  c('Barking & Dagenham', null, 'Barking Town Hall, Town Square', 'IG11 7LU', 51.5360, 0.0788, 'lbbd.gov.uk barking-dagenham.gov.uk bdreside.co.uk'),
  c('Barnet', null, '2 Bristol Avenue, Colindale', 'NW9 4EW', 51.5976, -0.2450, 'barnet.gov.uk barnethomes.org'),
  c('Bexley', null, 'Civic Offices, 2 Watling Street, Bexleyheath', 'DA6 7AT', 51.4556, 0.1536, 'bexley.gov.uk'),
  c('Brent', null, 'Brent Civic Centre, Engineers Way', 'HA9 0FJ', 51.5590, -0.2817, 'brent.gov.uk'),
  c('Bromley', null, 'Bromley Civic Centre, Churchill Court, Westmoreland Road', 'BR1 1AS', 51.3990, 0.0162, 'bromley.gov.uk'),
  c('Camden', null, '5 Pancras Square', 'N1C 4AG', 51.5335, -0.1250, 'camden.gov.uk'),
  c('City of London', null, 'Guildhall', 'EC2V 7HH', 51.5161, -0.0928, 'cityoflondon.gov.uk'),
  c('Croydon', null, 'Bernard Weatherill House, Mint Walk', 'CR0 1EA', 51.3715, -0.0988, 'croydon.gov.uk'),
  c('Ealing', null, 'Perceval House, Uxbridge Road', 'W5 2HL', 51.5133, -0.3089, 'ealing.gov.uk'),
  c('Enfield', null, 'Civic Centre, Silver Street', 'EN1 3XA', 51.6519, -0.0771, 'enfield.gov.uk'),
  c('Greenwich', null, 'The Woolwich Centre, Wellington Street', 'SE18 6HQ', 51.4892, 0.0667, 'royalgreenwich.gov.uk greenwich.gov.uk'),
  c('Hackney', null, 'Hackney Town Hall, Mare Street', 'E8 1EA', 51.5450, -0.0564, 'hackney.gov.uk'),
  c('Hammersmith & Fulham', null, 'Hammersmith Town Hall, King Street', 'W6 9JU', 51.4920, -0.2340, 'lbhf.gov.uk'),
  c('Haringey', null, 'Alexandra House, 10 Station Road, Wood Green', 'N22 7TR', 51.5973, -0.1109, 'haringey.gov.uk homesforharingey.org'),
  c('Harrow', null, 'Harrow Council Hub, Kenmore Avenue', 'HA3 8LU', 51.5887, -0.3239, 'harrow.gov.uk'),
  c('Havering', null, 'Havering Town Hall, Main Road, Romford', 'RM1 3BB', 51.5814, 0.1836, 'havering.gov.uk'),
  c('Hillingdon', null, 'Civic Centre, High Street, Uxbridge', 'UB8 1UW', 51.5435, -0.4768, 'hillingdon.gov.uk'),
  c('Hounslow', null, 'Hounslow House, 7 Bath Road', 'TW3 3EB', 51.4682, -0.3675, 'hounslow.gov.uk'),
  c('Islington', null, '222 Upper Street', 'N1 1XR', 51.5443, -0.1036, 'islington.gov.uk'),
  c('Kensington & Chelsea', null, 'Kensington Town Hall, Hornton Street', 'W8 7NX', 51.5024, -0.1953, 'rbkc.gov.uk'),
  c('Kingston upon Thames', null, 'Guildhall 2, High Street', 'KT1 1EU', 51.4077, -0.3059, 'kingston.gov.uk'),
  c('Lambeth', null, 'Civic Centre, 6 Brixton Hill', 'SW2 1EG', 51.4593, -0.1173, 'lambeth.gov.uk'),
  c('Lewisham', null, 'Laurence House, Catford Road', 'SE6 4RU', 51.4453, -0.0202, 'lewisham.gov.uk lewishamhomes.org.uk'),
  c('Merton', null, 'Merton Civic Centre, London Road, Morden', 'SM4 5DX', 51.4013, -0.1963, 'merton.gov.uk'),
  c('Newham', null, 'Newham Dockside, 1000 Dockside Road', 'E16 2QU', 51.5077, 0.0473, 'newham.gov.uk'),
  c('Redbridge', null, 'Lynton House, 255 High Road, Ilford', 'IG1 1NY', 51.5604, 0.0780, 'redbridge.gov.uk'),
  c('Richmond upon Thames', null, 'Civic Centre, York Street, Twickenham', 'TW1 3BZ', 51.4477, -0.3258, 'richmond.gov.uk'),
  c('Southwark', null, '160 Tooley Street', 'SE1 2QH', 51.5032, -0.0807, 'southwark.gov.uk'),
  c('Sutton', null, 'Civic Offices, St Nicholas Way', 'SM1 1EA', 51.3616, -0.1949, 'sutton.gov.uk suttonhousingpartnership.org.uk'),
  c('Tower Hamlets', null, 'Tower Hamlets Town Hall, Whitechapel Road', 'E1 1BJ', 51.5193, -0.0573, 'towerhamlets.gov.uk towerhamletshomes.org.uk'),
  c('Waltham Forest', null, 'Waltham Forest Town Hall, Forest Road', 'E17 4JF', 51.5912, -0.0135, 'walthamforest.gov.uk'),
  c('Wandsworth', null, 'Wandsworth Town Hall, High Street', 'SW18 2PU', 51.4574, -0.1909, 'wandsworth.gov.uk richmondandwandsworth.gov.uk'),
  c('Westminster', null, 'Westminster City Hall, Victoria Street', 'SW1E 6QP', 51.4976, -0.1374, 'westminster.gov.uk'),
  c('Broxbourne', 'Hertfordshire', 'Bishops College, Churchgate, Cheshunt', 'EN8 9XQ', 51.7031, -0.0476, 'broxbourne.gov.uk'),
  c('Dacorum', 'Hertfordshire', 'The Forum, Marlowes, Hemel Hempstead', 'HP1 1DN', 51.7541, -0.4731, 'dacorum.gov.uk'),
  c('East Hertfordshire', 'Hertfordshire', 'Wallfields, Pegs Lane, Hertford', 'SG13 8EQ', 51.7930, -0.0819, 'eastherts.gov.uk'),
  c('Hertsmere', 'Hertfordshire', 'Civic Offices, Elstree Way, Borehamwood', 'WD6 1WA', 51.6596, -0.2685, 'hertsmere.gov.uk'),
  c('North Hertfordshire', 'Hertfordshire', 'Council Offices, Gernon Road, Letchworth', 'SG6 3JF', 51.9778, -0.2256, 'north-herts.gov.uk'),
  c('St Albans', 'Hertfordshire', 'Civic Centre, St Peters Street', 'AL1 3JE', 51.7534, -0.3361, 'stalbans.gov.uk'),
  c('Stevenage', 'Hertfordshire', 'Daneshill House, Danestrete', 'SG1 1HN', 51.9013, -0.2032, 'stevenage.gov.uk'),
  c('Three Rivers', 'Hertfordshire', 'Three Rivers House, Northway, Rickmansworth', 'WD3 1RL', 51.6395, -0.4686, 'threerivers.gov.uk'),
  c('Watford', 'Hertfordshire', 'Town Hall, Hempstead Road', 'WD17 3EX', 51.6594, -0.4031, 'watford.gov.uk'),
  c('Welwyn Hatfield', 'Hertfordshire', 'The Campus, Welwyn Garden City', 'AL8 6AE', 51.8039, -0.2056, 'welhat.gov.uk'),
  c('Basildon', 'Essex', 'The Basildon Centre, St Martins Square', 'SS14 1DL', 51.5708, 0.4547, 'basildon.gov.uk'),
  c('Braintree', 'Essex', 'Causeway House, Bocking End', 'CM7 9HB', 51.8818, 0.5529, 'braintree.gov.uk'),
  c('Brentwood', 'Essex', 'Town Hall, Ingrave Road', 'CM15 8AY', 51.6184, 0.3078, 'brentwood.gov.uk'),
  c('Castle Point', 'Essex', 'Council Offices, Kiln Road, Benfleet', 'SS7 1TF', 51.5618, 0.5849, 'castlepoint.gov.uk'),
  c('Chelmsford', 'Essex', 'Civic Centre, Duke Street', 'CM1 1JE', 51.7368, 0.4654, 'chelmsford.gov.uk'),
  c('Colchester', 'Essex', 'Rowan House, Sheepen Road', 'CO3 3WG', 51.8926, 0.8927, 'colchester.gov.uk'),
  c('Epping Forest', 'Essex', 'Civic Offices, High Street, Epping', 'CM16 4BZ', 51.7015, 0.1144, 'eppingforestdc.gov.uk'),
  c('Harlow', 'Essex', 'Civic Centre, The Water Gardens', 'CM20 1WG', 51.7677, 0.0938, 'harlow.gov.uk'),
  c('Maldon', 'Essex', 'Council Offices, Princes Road', 'CM9 5DL', 51.7289, 0.6805, 'maldon.gov.uk'),
  c('Rochford', 'Essex', 'Council Offices, South Street', 'SS4 1BW', 51.5818, 0.7076, 'rochford.gov.uk'),
  c('Tendring', 'Essex', 'Town Hall, Station Road, Clacton', 'CO15 1SE', 51.7920, 1.1536, 'tendringdc.gov.uk'),
  c('Uttlesford', 'Essex', 'Council Offices, London Road, Saffron Walden', 'CB11 4ER', 52.0190, 0.2369, 'uttlesford.gov.uk'),
  c('Southend-on-Sea', 'Essex', 'Civic Centre, Victoria Avenue', 'SS2 6ER', 51.5449, 0.7090, 'southend.gov.uk'),
  c('Thurrock', 'Essex', 'Civic Offices, New Road, Grays', 'RM17 6SL', 51.4755, 0.3238, 'thurrock.gov.uk'),
  c('Ashford', 'Kent', 'Civic Centre, Tannery Lane', 'TN23 1PL', 51.1465, 0.8787, 'ashford.gov.uk'),
  c('Canterbury', 'Kent', 'Council Offices, Military Road', 'CT1 1YW', 51.2836, 1.0932, 'canterbury.gov.uk'),
  c('Dartford', 'Kent', 'Civic Centre, Home Gardens', 'DA1 1DR', 51.4467, 0.2193, 'dartford.gov.uk'),
  c('Dover', 'Kent', 'White Cliffs Business Park, Whitfield', 'CT16 3PJ', 51.1544, 1.2948, 'dover.gov.uk'),
  c('Folkestone & Hythe', 'Kent', 'Civic Centre, Castle Hill Avenue', 'CT20 2QY', 51.0795, 1.1698, 'folkestone-hythe.gov.uk'),
  c('Gravesham', 'Kent', 'Civic Centre, Windmill Street', 'DA12 1AU', 51.4400, 0.3685, 'gravesham.gov.uk'),
  c('Maidstone', 'Kent', 'Maidstone House, King Street', 'ME15 6JQ', 51.2726, 0.5265, 'maidstone.gov.uk'),
  c('Sevenoaks', 'Kent', 'Council Offices, Argyle Road', 'TN13 1HG', 51.2733, 0.1888, 'sevenoaks.gov.uk'),
  c('Swale', 'Kent', 'Swale House, East Street, Sittingbourne', 'ME10 3HT', 51.3395, 0.7410, 'swale.gov.uk'),
  c('Thanet', 'Kent', 'Council Offices, Cecil Street, Margate', 'CT9 1XZ', 51.3869, 1.3858, 'thanet.gov.uk'),
  c('Tonbridge & Malling', 'Kent', 'Gibson Building, Gibson Drive, Kings Hill', 'ME19 4LZ', 51.2743, 0.3917, 'tmbc.gov.uk'),
  c('Tunbridge Wells', 'Kent', 'Town Hall, Mount Pleasant Road', 'TN1 1RS', 51.1326, 0.2640, 'tunbridgewells.gov.uk'),
  c('Medway', 'Kent', 'Gun Wharf, Dock Road, Chatham', 'ME4 4TR', 51.3891, 0.5240, 'medway.gov.uk'),
  c('Kent County Council', 'Kent', 'Sessions House, County Road, Maidstone', 'ME14 1XQ', 51.2786, 0.5223, 'kent.gov.uk'),
  c('Elmbridge', 'Surrey', 'Civic Centre, High Street, Esher', 'KT10 9SD', 51.3699, -0.3619, 'elmbridge.gov.uk'),
  c('Epsom & Ewell', 'Surrey', 'Town Hall, The Parade', 'KT18 5BY', 51.3328, -0.2650, 'epsom-ewell.gov.uk'),
  c('Guildford', 'Surrey', 'Millmead House, Millmead', 'GU2 4BB', 51.2323, -0.5761, 'guildford.gov.uk'),
  c('Mole Valley', 'Surrey', 'Pippbrook, Dorking', 'RH4 1SJ', 51.2356, -0.3253, 'molevalley.gov.uk'),
  c('Reigate & Banstead', 'Surrey', 'Town Hall, Castlefield Road, Reigate', 'RH2 0SH', 51.2394, -0.2051, 'reigate-banstead.gov.uk'),
  c('Runnymede', 'Surrey', 'Civic Centre, Station Road, Addlestone', 'KT15 2AH', 51.3706, -0.4908, 'runnymede.gov.uk'),
  c('Spelthorne', 'Surrey', 'Council Offices, Knowle Green, Staines', 'TW18 1XB', 51.4297, -0.4992, 'spelthorne.gov.uk'),
  c('Surrey Heath', 'Surrey', 'Surrey Heath House, Knoll Road, Camberley', 'GU15 3HD', 51.3395, -0.7431, 'surreyheath.gov.uk'),
  c('Tandridge', 'Surrey', 'Council Offices, Station Road East, Oxted', 'RH8 0BT', 51.2572, -0.0002, 'tandridge.gov.uk'),
  c('Waverley', 'Surrey', 'The Burys, Godalming', 'GU7 1HR', 51.1871, -0.6097, 'waverley.gov.uk'),
  c('Woking', 'Surrey', 'Civic Offices, Gloucester Square', 'GU21 6YL', 51.3211, -0.5589, 'woking.gov.uk'),
  c('Slough', 'Berkshire', 'Observatory House, Windsor Road', 'SL1 2EL', 51.5072, -0.5964, 'slough.gov.uk'),
  c('Windsor & Maidenhead', 'Berkshire', 'Town Hall, St Ives Road, Maidenhead', 'SL6 1RF', 51.5220, -0.7186, 'rbwm.gov.uk'),
  c('Reading', 'Berkshire', 'Civic Offices, Bridge Street', 'RG1 2LU', 51.4528, -0.9736, 'reading.gov.uk'),
  c('Bracknell Forest', 'Berkshire', 'Time Square, Market Street', 'RG12 1JD', 51.4142, -0.7531, 'bracknell-forest.gov.uk'),
  c('Wokingham', 'Berkshire', 'Civic Offices, Shute End', 'RG40 1BN', 51.4118, -0.8390, 'wokingham.gov.uk'),
  c('West Berkshire', 'Berkshire', 'Council Offices, Market Street, Newbury', 'RG14 5LD', 51.3984, -1.3247, 'westberks.gov.uk'),
  c('Buckinghamshire', 'Buckinghamshire', 'The Gateway, Gatehouse Road, Aylesbury', 'HP19 8FF', 51.8224, -0.8264, 'buckinghamshire.gov.uk'),
  c('Milton Keynes', 'Buckinghamshire', 'Civic, 1 Saxon Gate East', 'MK9 3EJ', 52.0433, -0.7608, 'milton-keynes.gov.uk'),
  c('Luton', 'Bedfordshire', 'Town Hall, George Street', 'LU1 2BQ', 51.8799, -0.4178, 'luton.gov.uk'),
  c('Bedford', 'Bedfordshire', 'Borough Hall, Cauldwell Street', 'MK42 9AP', 52.1324, -0.4701, 'bedford.gov.uk'),
  c('Central Bedfordshire', 'Bedfordshire', 'Priory House, Monks Walk, Chicksands', 'SG17 5TQ', 52.0355, -0.3606, 'centralbedfordshire.gov.uk'),
  c('Crawley', 'West Sussex', 'Town Hall, The Boulevard', 'RH10 1UZ', 51.1168, -0.1838, 'crawley.gov.uk'),
  c('Mid Sussex', 'West Sussex', 'Oaklands, Oaklands Road, Haywards Heath', 'RH16 1SS', 51.0018, -0.1092, 'midsussex.gov.uk'),
  c('Horsham', 'West Sussex', 'Parkside, Chart Way', 'RH12 1RL', 51.0644, -0.3225, 'horsham.gov.uk'),
  c('Bournemouth, Christchurch and Poole', 'Dorset', 'Civic Centre, Bourne Avenue', 'BH2 6DY', 50.7224, -1.8820, 'bcpcouncil.gov.uk'),
  c('Norwich', 'Norfolk', 'City Hall, St Peters Street', 'NR2 1NH', 52.6286, 1.2916, 'norwich.gov.uk'),
  c('East Devon', 'Devon', 'Blackdown House, Border Road, Honiton', 'EX14 1EJ', 50.7940, -3.2069, 'eastdevon.gov.uk'),
  c('Brighton & Hove', 'East Sussex', 'Hove Town Hall, Norton Road', 'BN3 3BQ', 50.8288, -0.1703, 'brighton-hove.gov.uk'),
  c('Southampton', 'Hampshire', 'Civic Centre, Civic Centre Road', 'SO14 7LY', 50.9077, -1.4070, 'southampton.gov.uk'),
  c('Portsmouth', 'Hampshire', 'Civic Offices, Guildhall Square', 'PO1 2AL', 50.7973, -1.0913, 'portsmouthcc.gov.uk'),
  c('Oxford', 'Oxfordshire', 'Town Hall, St Aldate’s', 'OX1 1BX', 51.7517, -1.2569, 'oxford.gov.uk'),
  c('Cambridge', 'Cambridgeshire', 'The Guildhall, Market Square', 'CB2 3QJ', 52.2048, 0.1193, 'cambridge.gov.uk'),
  c('Peterborough', 'Cambridgeshire', 'Sand Martin House, Bittern Way', 'PE2 8TY', 52.5665, -0.2377, 'peterborough.gov.uk'),
  c('Birmingham', 'West Midlands', 'Council House, Victoria Square', 'B1 1BB', 52.4801, -1.9029, 'birmingham.gov.uk'),
];
