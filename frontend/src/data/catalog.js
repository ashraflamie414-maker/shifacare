export const PRODUCTS_DATA = [
  { id: 1, name: "Paracetamol 500 mg Tablets", description: "Tablets for relief of mild pain and fever. Always read the leaflet before use.", price: 35, image: "product-1.svg", category: "Pain Relief", form: "Tablets", needs: ["pain", "cold-flu"], audiences: ["adults", "seniors"] },
  { id: 2, name: "Vitamin C 1000 mg Effervescent", description: "Fizzy orange-flavored tablets to dissolve in water, a tube of 20.", price: 120, image: "product-2.svg", category: "Vitamins", form: "Effervescent tablets", needs: ["vitamins", "cold-flu"], audiences: ["adults", "seniors"] },
  { id: 3, name: "Cold & Flu Relief Sachets", description: "Hot-drink sachets to ease cold and flu symptoms, box of 10.", price: 85, image: "product-3.svg", category: "Cold & Flu", form: "Sachets", needs: ["cold-flu"], audiences: ["adults", "seniors"] },
  { id: 4, name: "Moisturizing Hand & Body Cream", description: "Rich daily cream for dry skin, fragrance free, 100 ml tube.", price: 95, image: "product-4.svg", category: "Skin Care", form: "Cream", needs: ["skin"], audiences: ["adults", "seniors"] },
  { id: 5, name: "Family First Aid Kit", description: "A compact case with bandages, gauze, antiseptic wipes, tape and scissors.", price: 350, image: "product-5.svg", category: "First Aid", form: "Kit", needs: ["first-aid"], audiences: ["adults", "kids", "seniors"] },
  { id: 6, name: "Digital Thermometer", description: "Fast, easy-to-read digital thermometer with a fever beep.", price: 150, image: "product-6.svg", category: "First Aid", form: "Device", needs: ["first-aid", "cold-flu"], audiences: ["adults", "kids", "seniors"] },
  { id: 7, name: "Oral Rehydration Salts", description: "Lemon-flavored salts to mix with water, a box of 6 sachets.", price: 40, image: "product-7.svg", category: "Digestive Health", form: "Sachets", needs: ["digestive"], audiences: ["adults", "kids", "seniors"] },
  { id: 8, name: "Children's Multivitamin Syrup", description: "Berry-flavored daily multivitamin syrup with a measuring cup, 150 ml.", price: 110, image: "product-8.svg", category: "Vitamins", form: "Syrup", needs: ["vitamins"], audiences: ["kids"] },
  { id: 10, name: "Children's Paracetamol Syrup", description: "Strawberry-flavored syrup for fever and mild pain in children. Follow the leaflet dose and ask your pharmacist.", price: 45, image: "product-10.svg", category: "Pain Relief", form: "Syrup", needs: ["pain", "cold-flu"], audiences: ["kids"] },
  { id: 11, name: "Saline Nasal Drops", description: "Gentle saline drops to clear a blocked nose, suitable for babies and children, 15 ml.", price: 55, image: "product-11.svg", category: "Cold & Flu", form: "Drops", needs: ["cold-flu"], audiences: ["kids", "adults"] },
  { id: 9, name: "Sunscreen SPF 50+", description: "Light, non-greasy daily sun protection for face and body, 75 ml.", price: 220, image: "product-9.svg", category: "Skin Care", form: "Lotion", needs: ["skin"], audiences: ["adults"] }
];

export const NEED_LABELS = {
  "pain": "Pain & fever",
  "cold-flu": "Cold & flu",
  "vitamins": "Vitamins",
  "skin": "Skin care",
  "digestive": "Digestive health",
  "first-aid": "First aid"
};

export const AUDIENCE_LABELS = {
  "adults": "Adults",
  "kids": "Children",
  "seniors": "Seniors"
};

