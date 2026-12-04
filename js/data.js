/* =====================================================
   KANISHQ REALTY — SAMPLE PROPERTY DATA
   -----------------------------------------------------
   ALL listings below are ILLUSTRATIVE SAMPLES.
   They are NOT real inventory, and no property here is
   claimed to be available. Replace this file (or connect
   a backend) when verified listings are supplied.

   Field guide:
     id           unique id used in property.html?id=...
     category     buy | rent | luxury | commercial
     mode         sale | rent
     type         Apartment, Villa, Penthouse, Independent House,
                  Office Space, Retail Shop, Showroom, Co-working,
                  Commercial Floor, Commercial Space
     priceValue   number in rupees (for filtering)
                  (for rent: rupees per month)
     priceLabel   text shown on the card
     image        file name (without .svg) in assets/images/
     gallery      list of image names for the detail page
     configurations, searchKeywords and detailUrl are used by project listings.
   ===================================================== */

var KANISHQ_GLOBAL = typeof window !== "undefined" ? window : globalThis;

KANISHQ_GLOBAL.KANISHQ_CONTACT = {
    phones: [
        { display: "+91 77589 73133", tel: "+917758973133", whatsapp: "https://wa.me/917758973133" },
        { display: "+91 96191 45043", tel: "+919619145043", whatsapp: "https://wa.me/919619145043" }
    ]
};

KANISHQ_GLOBAL.KANISHQ_PEARL_PROVIDENCE = {
    id: "pearl-providence",
    category: "buy",
    mode: "sale",
    type: "Apartment",
    featured: false,
    label: "Featured Project",
    title: "Pearl Providence",
    projectName: "Pearl Providence",
    developer: "Chandiwala Developers",
    projectSlug: "pearl-providence",
    detailUrl: "pearl-providence.html",
    protectedDocuments: [
        { id: "floor-plans", title: "Pearl Providence floor plans", preview: true },
        { id: "brochure", title: "Pearl Providence project brochure", preview: false }
    ],
    locality: "Jogeshwari West",
    city: "Mumbai",
    address: "Behind Millat Hospital, SV Road, Jogeshwari West, Mumbai, Maharashtra 400102",
    zone: "Behind Millat Hospital · SV Road",
    description: "Pearl Providence by Chandiwala Developers offers 2, 3 and 4 BHK balcony residences across two towers on approximately 1.5 acres, with four flats per floor and four high-speed elevators.",
    priceValue: 18300000,
    priceLabel: "From ₹1.83 Cr",
    image: "pearl-providence/hero-night.webp",
    gallery: [
        "pearl-providence/hero-night.webp",
        "pearl-providence/exterior-day.webp",
        "pearl-providence/podium-evening.webp",
        "pearl-providence/city-view-01.webp",
        "pearl-providence/city-view-02.webp",
        "pearl-providence/city-view-03.webp",
        "pearl-providence/city-view-04.webp",
        "pearl-providence/banquet-hall.webp",
        "pearl-providence/gym-fitness.webp",
        "pearl-providence/landscaped-walk.webp",
        "pearl-providence/indoor-games.webp"
    ],
    configurations: [
        {
            beds: 2,
            sizes: [653, 678, 785],
            pricedFromArea: 653,
            startingPrice: 18300000,
            startingPriceLabel: "₹1.83 Cr onwards"
        },
        {
            beds: 3,
            sizes: [838, 910, 928],
            pricedFromArea: 838,
            startingPrice: 25100000,
            startingPriceLabel: "₹2.51 Cr onwards"
        },
        {
            beds: 4,
            sizes: [1459],
            pricedFromArea: 1459,
            startingPrice: 46700000,
            startingPriceLabel: "₹4.67 Cr onwards"
        }
    ],
    searchKeywords: [
        "Pearl Providence", "Chandiwala Developers", "Chandiwala",
        "Jogeshwari West", "Jogeshwari", "Mumbai", "SV Road",
        "Millat Hospital", "2 BHK", "2BHK", "3 BHK", "3BHK",
        "4 BHK", "4BHK", "653 sq ft", "653 sqft", "678 sq ft",
        "678 sqft", "785 sq ft", "785 sqft", "838 sq ft", "838 sqft",
        "910 sq ft", "910 sqft", "928 sq ft", "928 sqft",
        "1459 sq ft", "1459 sqft"
    ],
    overviewFacts: [
        { value: "2", label: "Magnificent towers" },
        { value: "≈ 1.5 acres", label: "Project land area" },
        { value: "4", label: "Flats per floor" },
        { value: "4", label: "High-speed elevators" }
    ],
    amenities: [
        {
            name: "Swimming Pool",
            icon: "pool.svg",
            image: "pearl-providence/podium-evening.webp",
            alt: "Swimming pool in the residential podium render"
        },
        {
            name: "Grand Banquet Hall",
            icon: "banquet.svg",
            image: "pearl-providence/banquet-hall.webp",
            alt: "Grand banquet hall interior"
        },
        {
            name: "Landscaped Gardens",
            icon: "garden.svg",
            image: "pearl-providence/landscaped-walk.webp",
            alt: "Landscaped residential walking path"
        },
        {
            name: "Children's Play Area",
            icon: "play.svg",
            image: "",
            alt: ""
        },
        {
            name: "Gym",
            icon: "gym.svg",
            image: "pearl-providence/gym-fitness.webp",
            alt: "Residential fitness gym"
        }
    ],
    connectivity: [
        { title: "JVLR", detail: "Minutes away" },
        { title: "Western Express Highway", detail: "Minutes away" },
        { title: "Metro and railway stations", detail: "Well-connected" },
        { title: "120-ft wide road", detail: "Smooth accessibility to Andheri" }
    ],
    projectDetails: [
        { label: "Project", value: "Pearl Providence" },
        { label: "Developer", value: "Chandiwala Developers" },
        { label: "Location", value: "Jogeshwari West, Mumbai" },
        { label: "Address", value: "Behind Millat Hospital, SV Road" },
        { label: "Property type", value: "Residential Apartments" },
        { label: "Configurations", value: "2, 3 & 4 BHK balcony residences" },
        { label: "Towers", value: "2" },
        { label: "Land area", value: "Approximately 1.5 acres" },
        { label: "Flats per floor", value: "4" },
        { label: "Elevators", value: "4 high-speed elevators" }
    ],
    galleryCaptions: [
        "Pearl Providence exterior at night",
        "Pearl Providence exterior by day",
        "Podium and swimming pool render",
        "Mumbai skyline view",
        "Mumbai skyline view",
        "Mumbai skyline view",
        "Mumbai skyline view",
        "Banquet hall interior",
        "Fitness gym",
        "Landscaped walking path",
        "Indoor games room"
    ]
};

KANISHQ_GLOBAL.KANISHQ_PROPERTIES = [

    /* ---------- BUY ---------- */
    {
        id: "b1", category: "buy", mode: "sale", type: "Apartment", featured: true,
        title: "2 BHK Apartment", locality: "Andheri East", city: "Mumbai",
        priceValue: 16500000, priceLabel: "₹1.65 Cr",
        beds: 2, baths: 2, area: 980, status: "Ready to move",
        image: "property-2bhk-andheri.webp", gallery: ["property-2bhk-andheri.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "property-3bhk-residence.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "b2", category: "buy", mode: "sale", type: "Apartment", featured: true,
        title: "3 BHK Residence", locality: "Bandra West", city: "Mumbai",
        priceValue: 32000000, priceLabel: "₹3.20 Cr",
        beds: 3, baths: 3, area: 1350, status: "Ready to move",
        image: "property-3bhk-residence.webp", gallery: ["property-3bhk-residence.webp", "property-details-luxury-interior.webp", "luxury-penthouse-interior.webp", "property-2bhk-andheri.webp", "rent-premium-apartment.webp"]
    },
    {
        id: "b3", category: "buy", mode: "sale", type: "Villa", featured: true, label: "Luxury",
        title: "Luxury Villa", locality: "Juhu", city: "Mumbai",
        priceValue: 125000000, priceLabel: "₹12.50 Cr",
        beds: 5, baths: 5, area: 4200, status: "Ready to move",
        image: "luxury-villa-juhu.webp", gallery: ["luxury-villa-juhu.webp", "luxury-penthouse-interior.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "home-hero-villa.webp"]
    },
    {
        id: "b4", category: "buy", mode: "sale", type: "Apartment", featured: true,
        title: "3 BHK Luxury Apartment", locality: "Andheri East", city: "Mumbai",
        priceValue: 32000000, priceLabel: "₹3.20 Cr",
        beds: 3, baths: 3, area: 1250, status: "Ready to move",
        image: "property-details-luxury-interior.webp", gallery: ["property-details-luxury-interior.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp", "property-2bhk-andheri.webp", "property-3bhk-residence.webp"]
    },
    {
        id: "b5", category: "buy", mode: "sale", type: "Apartment", featured: false,
        title: "2 BHK Apartment", locality: "Powai", city: "Mumbai",
        priceValue: 21000000, priceLabel: "₹2.10 Cr",
        beds: 2, baths: 2, area: 1050, status: "Under construction",
        image: "property-3bhk-residence.webp", gallery: ["property-3bhk-residence.webp", "property-details-luxury-interior.webp", "property-2bhk-andheri.webp", "rent-premium-apartment.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "b6", category: "buy", mode: "sale", type: "Apartment", featured: false,
        title: "1 BHK Apartment", locality: "Borivali", city: "Mumbai",
        priceValue: 9500000, priceLabel: "₹95 L",
        beds: 1, baths: 1, area: 560, status: "Ready to move",
        image: "property-2bhk-andheri.webp", gallery: ["property-2bhk-andheri.webp", "property-details-luxury-interior.webp", "property-3bhk-residence.webp", "rent-premium-apartment.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "b7", category: "buy", mode: "sale", type: "Apartment", featured: false,
        title: "3 BHK Apartment", locality: "Thane", city: "Thane",
        priceValue: 14500000, priceLabel: "₹1.45 Cr",
        beds: 3, baths: 2, area: 1120, status: "Under construction",
        image: "property-3bhk-residence.webp", gallery: ["property-3bhk-residence.webp", "property-details-luxury-interior.webp", "property-2bhk-andheri.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp"]
    },
    {
        id: "b8", category: "buy", mode: "sale", type: "Apartment", featured: false,
        title: "2 BHK Apartment", locality: "Navi Mumbai", city: "Navi Mumbai",
        priceValue: 11000000, priceLabel: "₹1.10 Cr",
        beds: 2, baths: 2, area: 940, status: "Ready to move",
        image: "property-2bhk-andheri.webp", gallery: ["property-2bhk-andheri.webp", "property-details-luxury-interior.webp", "property-3bhk-residence.webp", "rent-premium-apartment.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "b9", category: "buy", mode: "sale", type: "Independent House", featured: false,
        title: "4 BHK Independent House", locality: "Thane", city: "Thane",
        priceValue: 38000000, priceLabel: "₹3.80 Cr",
        beds: 4, baths: 4, area: 2400, status: "Ready to move",
        image: "home-hero-villa.webp", gallery: ["home-hero-villa.webp", "property-details-luxury-interior.webp", "luxury-villa-juhu.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp"]
    },
    {
        id: "b10", category: "buy", mode: "sale", type: "Penthouse", featured: false,
        title: "4 BHK Penthouse", locality: "Powai", city: "Mumbai",
        priceValue: 75000000, priceLabel: "₹7.50 Cr",
        beds: 4, baths: 4, area: 2800, status: "Ready to move",
        image: "luxury-penthouse-interior.webp", gallery: ["luxury-penthouse-interior.webp", "property-details-luxury-interior.webp", "property-3bhk-residence.webp", "rent-premium-apartment.webp", "property-2bhk-andheri.webp"]
    },
    {
        id: "b11", category: "buy", mode: "sale", type: "Villa", featured: false,
        title: "4 BHK Villa", locality: "Borivali", city: "Mumbai",
        priceValue: 52000000, priceLabel: "₹5.20 Cr",
        beds: 4, baths: 4, area: 3100, status: "Under construction",
        image: "luxury-villa-juhu.webp", gallery: ["luxury-villa-juhu.webp", "property-details-luxury-interior.webp", "home-hero-villa.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp"]
    },
    {
        id: "b12", category: "buy", mode: "sale", type: "Apartment", featured: false,
        title: "3 BHK Apartment", locality: "Bandra West", city: "Mumbai",
        priceValue: 48000000, priceLabel: "₹4.80 Cr",
        beds: 3, baths: 3, area: 1500, status: "Ready to move",
        image: "property-3bhk-residence.webp", gallery: ["property-3bhk-residence.webp", "property-details-luxury-interior.webp", "property-2bhk-andheri.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp"]
    },
    KANISHQ_GLOBAL.KANISHQ_PEARL_PROVIDENCE,

    /* ---------- RENT ---------- */
    {
        id: "r1", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "1 BHK Apartment", locality: "Goregaon", city: "Mumbai",
        priceValue: 35000, priceLabel: "₹35,000/mo",
        beds: 1, baths: 1, area: 620, furnished: "Furnished", availability: "Immediate",
        image: "property-details-luxury-interior.webp", gallery: ["property-details-luxury-interior.webp", "rent-premium-apartment.webp", "property-2bhk-andheri.webp", "luxury-penthouse-interior.webp", "property-3bhk-residence.webp"]
    },
    {
        id: "r2", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "2 BHK Flat", locality: "Andheri East", city: "Mumbai",
        priceValue: 55000, priceLabel: "₹55,000/mo",
        beds: 2, baths: 2, area: 950, furnished: "Semi-furnished", availability: "Within 30 days",
        image: "rent-premium-apartment.webp", gallery: ["rent-premium-apartment.webp", "property-details-luxury-interior.webp", "property-3bhk-residence.webp", "luxury-penthouse-interior.webp", "property-2bhk-andheri.webp"]
    },
    {
        id: "r3", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "3 BHK Apartment", locality: "Malad West", city: "Mumbai",
        priceValue: 80000, priceLabel: "₹80,000/mo",
        beds: 3, baths: 3, area: 1300, furnished: "Furnished", availability: "Immediate",
        image: "property-3bhk-residence.webp", gallery: ["property-3bhk-residence.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "property-2bhk-andheri.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "r4", category: "rent", mode: "rent", type: "Commercial Space", featured: false,
        title: "Commercial Space", locality: "Vile Parle", city: "Mumbai",
        priceValue: 250000, priceLabel: "₹2.50 L/mo",
        beds: 0, baths: 2, area: 1800, furnished: "Unfurnished", availability: "Next month",
        image: "commercial-office-building.webp", gallery: ["commercial-office-building.webp", "office-3", "cowork-1", "shop-1", "office-2"]
    },
    {
        id: "r5", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "2 BHK Apartment", locality: "Powai", city: "Mumbai",
        priceValue: 62000, priceLabel: "₹62,000/mo",
        beds: 2, baths: 2, area: 1050, furnished: "Semi-furnished", availability: "Immediate",
        image: "property-2bhk-andheri.webp", gallery: ["property-2bhk-andheri.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "property-3bhk-residence.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "r6", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "1 BHK Apartment", locality: "Thane", city: "Thane",
        priceValue: 22000, priceLabel: "₹22,000/mo",
        beds: 1, baths: 1, area: 540, furnished: "Unfurnished", availability: "Within 30 days",
        image: "property-3bhk-residence.webp", gallery: ["property-3bhk-residence.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "property-2bhk-andheri.webp", "luxury-penthouse-interior.webp"]
    },
    {
        id: "r7", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "3 BHK Apartment", locality: "Bandra West", city: "Mumbai",
        priceValue: 120000, priceLabel: "₹1.20 L/mo",
        beds: 3, baths: 3, area: 1450, furnished: "Furnished", availability: "Next month",
        image: "rent-premium-apartment.webp", gallery: ["rent-premium-apartment.webp", "property-details-luxury-interior.webp", "luxury-penthouse-interior.webp", "property-3bhk-residence.webp", "property-2bhk-andheri.webp"]
    },
    {
        id: "r8", category: "rent", mode: "rent", type: "Apartment", featured: false,
        title: "2 BHK Apartment", locality: "Navi Mumbai", city: "Navi Mumbai",
        priceValue: 38000, priceLabel: "₹38,000/mo",
        beds: 2, baths: 2, area: 900, furnished: "Semi-furnished", availability: "Immediate",
        image: "property-2bhk-andheri.webp", gallery: ["property-2bhk-andheri.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "property-3bhk-residence.webp", "luxury-penthouse-interior.webp"]
    },

    /* ---------- LUXURY ---------- */
    {
        id: "l1", category: "luxury", mode: "sale", type: "Penthouse", featured: true, label: "Luxury",
        title: "Sea View Penthouse", locality: "Worli", city: "Mumbai",
        priceValue: 250000000, priceLabel: "₹25.00 Cr",
        beds: 4, baths: 5, area: 4800, status: "Ready to move",
        image: "luxury-penthouse-interior.webp", gallery: ["luxury-penthouse-interior.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp", "luxury-villa-juhu.webp", "home-hero-villa.webp"]
    },
    {
        id: "l2", category: "luxury", mode: "sale", type: "Villa", featured: true, label: "Luxury",
        title: "Luxury Villa", locality: "Juhu", city: "Mumbai",
        priceValue: 180000000, priceLabel: "₹18.00 Cr",
        beds: 5, baths: 6, area: 5200, status: "Ready to move",
        image: "luxury-villa-juhu.webp", gallery: ["luxury-villa-juhu.webp", "luxury-penthouse-interior.webp", "property-details-luxury-interior.webp", "home-hero-villa.webp", "rent-premium-apartment.webp"]
    },
    {
        id: "l3", category: "luxury", mode: "sale", type: "Penthouse", featured: true, label: "Luxury",
        title: "Sky Villa", locality: "Bandra", city: "Mumbai",
        priceValue: 320000000, priceLabel: "₹32.00 Cr",
        beds: 5, baths: 6, area: 6000, status: "Under construction",
        image: "rent-premium-apartment.webp", gallery: ["rent-premium-apartment.webp", "luxury-penthouse-interior.webp", "property-details-luxury-interior.webp", "luxury-villa-juhu.webp", "home-hero-villa.webp"]
    },
    {
        id: "l4", category: "luxury", mode: "sale", type: "Premium Residence", featured: false, label: "Luxury",
        title: "Premium Residence", locality: "Powai", city: "Mumbai",
        priceValue: 98000000, priceLabel: "₹9.80 Cr",
        beds: 4, baths: 4, area: 3300, status: "Ready to move",
        image: "property-details-luxury-interior.webp", gallery: ["property-details-luxury-interior.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp", "luxury-villa-juhu.webp", "property-2bhk-andheri.webp"]
    },
    {
        id: "l5", category: "luxury", mode: "sale", type: "High-end Apartment", featured: false, label: "Luxury",
        title: "High-end Apartment", locality: "Worli", city: "Mumbai",
        priceValue: 145000000, priceLabel: "₹14.50 Cr",
        beds: 4, baths: 4, area: 3000, status: "Ready to move",
        image: "property-2bhk-andheri.webp", gallery: ["property-2bhk-andheri.webp", "property-details-luxury-interior.webp", "luxury-penthouse-interior.webp", "rent-premium-apartment.webp", "property-3bhk-residence.webp"]
    },
    {
        id: "l6", category: "luxury", mode: "sale", type: "Villa", featured: false, label: "Luxury",
        title: "Garden Villa", locality: "Juhu", city: "Mumbai",
        priceValue: 220000000, priceLabel: "₹22.00 Cr",
        beds: 6, baths: 6, area: 6400, status: "Ready to move",
        image: "home-hero-villa.webp", gallery: ["home-hero-villa.webp", "luxury-villa-juhu.webp", "luxury-penthouse-interior.webp", "property-details-luxury-interior.webp", "rent-premium-apartment.webp"]
    },

    /* ---------- COMMERCIAL ---------- */
    {
        id: "c1", category: "commercial", mode: "sale", type: "Office Space", featured: false,
        title: "Office Space", locality: "BKC", city: "Mumbai",
        priceValue: 45000000, priceLabel: "₹4.50 Cr",
        beds: 0, baths: 2, area: 1500, availability: "Immediate", zone: "Business District — Tower A",
        image: "commercial-office-building.webp", gallery: ["commercial-office-building.webp", "office-1", "office-3", "cowork-1", "shop-1"]
    },
    {
        id: "c2", category: "commercial", mode: "sale", type: "Retail Shop", featured: false,
        title: "Retail Shop", locality: "Andheri", city: "Mumbai",
        priceValue: 22000000, priceLabel: "₹2.20 Cr",
        beds: 0, baths: 1, area: 600, availability: "Immediate", zone: "High-street frontage",
        image: "shop-1", gallery: ["shop-1", "shop-2", "office-1", "office-3", "cowork-1"]
    },
    {
        id: "c3", category: "commercial", mode: "sale", type: "Commercial Floor", featured: false,
        title: "Commercial Floor", locality: "Lower Parel", city: "Mumbai",
        priceValue: 90000000, priceLabel: "₹9.00 Cr",
        beds: 0, baths: 4, area: 4200, availability: "Within 30 days", zone: "Mill-compound zone",
        image: "commercial-office-building.webp", gallery: ["commercial-office-building.webp", "office-1", "office-3", "cowork-1", "shop-2"]
    },
    {
        id: "c4", category: "commercial", mode: "rent", type: "Showroom", featured: false,
        title: "Showroom", locality: "Andheri East", city: "Mumbai",
        priceValue: 180000, priceLabel: "₹1.80 L/mo",
        beds: 0, baths: 2, area: 1400, availability: "Next month", zone: "Main-road frontage",
        image: "shop-2", gallery: ["shop-2", "shop-1", "office-1", "office-3", "cowork-1"]
    },
    {
        id: "c5", category: "commercial", mode: "rent", type: "Co-working", featured: false,
        title: "Co-working Floor", locality: "Powai", city: "Mumbai",
        priceValue: 320000, priceLabel: "₹3.20 L/mo",
        beds: 0, baths: 4, area: 3000, availability: "Immediate", zone: "Tech-park zone",
        image: "cowork-1", gallery: ["cowork-1", "office-3", "office-1", "office-2", "shop-1"]
    },
    {
        id: "c6", category: "commercial", mode: "rent", type: "Office Space", featured: false,
        title: "Office Space", locality: "Thane", city: "Thane",
        priceValue: 85000, priceLabel: "₹85,000/mo",
        beds: 0, baths: 2, area: 1100, availability: "Within 30 days", zone: "Industrial-estate zone",
        image: "commercial-office-building.webp", gallery: ["commercial-office-building.webp", "office-1", "cowork-1", "office-2", "shop-1"]
    }
];

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        contact: KANISHQ_GLOBAL.KANISHQ_CONTACT,
        pearlProvidence: KANISHQ_GLOBAL.KANISHQ_PEARL_PROVIDENCE,
        properties: KANISHQ_GLOBAL.KANISHQ_PROPERTIES
    };
}
