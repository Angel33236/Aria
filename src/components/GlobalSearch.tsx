import { Search } from "lucide-react";

export function GlobalSearch() {
  return <form className="global-search" action="/productos" method="get" role="search"><Search size={16} aria-hidden="true" /><input name="q" type="search" placeholder="Buscar una creación" aria-label="Buscar productos" /></form>;
}
