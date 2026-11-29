import { ChefHatIcon, UtensilsIcon } from 'lucide-vue-next'
import type { Component } from 'vue'
import { pantryIcon } from '@/lib/pantry'
import type { ReviewKind } from '@/lib/reviewKinds'

export const kindIcons: Record<ReviewKind, Component> = { restaurant: UtensilsIcon, recipe: ChefHatIcon, pantryItem: pantryIcon }

// kindLabels name the kinds in a digest. See decision 00013.
export const kindLabels: Record<ReviewKind, string> = { restaurant: 'Ate out', recipe: 'Cooked', pantryItem: 'Tasted' }
