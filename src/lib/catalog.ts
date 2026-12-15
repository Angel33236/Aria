import type { Product } from "@/lib/types";

export const images = {
  logo: "/img/logo.jpeg",
  collection: "/img/fundas.jpeg",
  pinkLanyard: "/img/cuelgamovil-rosa.jpeg",
  pinkStrap: "/img/cinta-rosa.jpeg",
  colorCollection: "/img/cuelgamoviles.jpeg",
};

export const products: Product[] = [
  { id: "cuelgamovil-vichy", name: "Cuelgamóvil Vichy", category: "Cuelgamóviles", price: 18, image: images.pinkLanyard, tone: "Rosa empolvado", description: "Una cinta ligera y alegre para llevar tu móvil siempre contigo.", keywords: ["cuelgamóvil", "móvil", "vichy", "rosa"], available: true, fabricMode: "all", compatibleFabricIds: [], customizationOptions: [] },
  { id: "funda-nudo", name: "Funda con nudo", category: "Fundas de ordenador", price: 32, image: images.collection, tone: "Vichy pastel", description: "Funda acolchada con cierre de nudo, pensada para proteger tus dispositivos.", keywords: ["funda", "ordenador", "ipad", "protección"], available: true, fabricMode: "all", compatibleFabricIds: [], customizationOptions: [] },
  { id: "cinta-llaves", name: "Cinta para llaves", category: "Cuelgallaves", price: 14, image: images.pinkStrap, tone: "Rosa chicle", description: "Una cinta de muñeca cómoda para tener tus llaves localizadas.", keywords: ["cuelgallaves", "llaves", "cinta", "rosa"], available: true, fabricMode: "all", compatibleFabricIds: [], customizationOptions: [] },
];

export const fabrics = [
  { id: "vichy-rosa", name: "Vichy rosa", detail: "Rosa · Cuadros", image: images.collection, color: "Rosa", availabilityState: "available" as const },
  { id: "vichy-azul", name: "Vichy azul", detail: "Azul cielo · Cuadros", image: images.collection, color: "Azul", availabilityState: "available" as const },
  { id: "vichy-verde", name: "Vichy verde", detail: "Verde salvia · Cuadros", image: images.collection, color: "Verde", availabilityState: "available" as const },
  { id: "vichy-lila", name: "Vichy lila", detail: "Lila · Cuadros", image: images.collection, color: "Lila", availabilityState: "available" as const },
];

export const euro = (value: number) => `${value.toFixed(2).replace(".", ",")} €`;

export type Profile = {
  id: string; name: string; photo: string; cover: string; bio: string;
  specialty: string; color: string; accessEmail: string; visible: boolean;
};

export const initialProfiles: Profile[] = [
  { id: "angel", name: "Ángel", photo: images.logo, cover: images.pinkLanyard, bio: "Me gusta convertir ideas bonitas en piezas que puedas disfrutar cada día.", specialty: "Diseño y acabados", color: "#dfa9bb", accessEmail: "angelnuunoo@gmail.com", visible: true },
  { id: "nazaret", name: "Nazaret", photo: images.logo, cover: images.collection, bio: "Detrás de cada tela hay una historia y un montón de posibilidades.", specialty: "Selección de telas", color: "#cbbce4", accessEmail: "", visible: true },
];
