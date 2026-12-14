import { Reveal } from './Reveal';
import { useEffect, useState } from 'react';

import type { ApiFood } from '../api/types';
import { DISCOVERY_ITEMS, HERO_FOOD_IMAGES, dailyInsightIndex } from '../lib/content';
import type { DiscoveryItem } from '../lib/content';
import type { LandingSection } from './Navbar';

interface LandingProps {
  section: LandingSection;
  isAuthenticated: boolean;
  onGetStarted: () => void;
  onSelectSection: (section: LandingSection) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearch: (event: React.FormEvent) => void;
  searchResults: ApiFood[];
  searched: boolean;
  searching: boolean;
  searchError?: string | null;
}


function dietBadge(food: ApiFood): string {
  if (food.is_vegan) return 'Vegan (Plant)';
  if (food.is_vegetarian) return 'Vegetarian';
  return 'Non-Vegetarian';
}

function Hero({
  isAuthenticated,
  onGetStarted,
  onSelectSection,
}: Pick<LandingProps, 'isAuthenticated' | 'onGetStarted' | 'onSelectSection'>) {
  const [heroIndex, setHeroIndex] = useState(0);
  const [discovery, setDiscovery] = useState<DiscoveryItem>(DISCOVERY_ITEMS[0]);
  const [insightIndex, setInsightIndex] = useState(() => dailyInsightIndex(DISCOVERY_ITEMS[0].insights.length));

  useEffect(() => {
    const timer = window.setInterval(
      () => setHeroIndex((index) => (index + 1) % HERO_FOOD_IMAGES.length),
      5000,
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(
      () => setInsightIndex((index) => (index + 1) % discovery.insights.length),
      5000,
    );
    return () => window.clearInterval(timer);
  }, [discovery]);

  const insight = discovery.insights[insightIndex];

  return (
    <>
      <div className="landing-container">
        {HERO_FOOD_IMAGES.map((image, index) => (
          <div
            key={image}
            className={`hero-food-image ${index === heroIndex ? 'active' : ''}`}
            style={{ backgroundImage: `url(${image})` }}
            aria-hidden="true"
          />
        ))}
        <main className="content-overlay">
          {/* The hero is already on screen, so these reveal on mount rather
              than on scroll, staggered badge → headline → copy → actions. */}
          <Reveal index={0}>
            <span className="title-badge">Personalized Health Platform</span>
          </Reveal>
          <Reveal index={1}>
            <h1 className="main-title">
              Smart nutrition management,<br />tailored for you.
            </h1>
          </Reveal>
          <Reveal index={2}>
            <p className="main-description">
              Calculate your BMI and BMR, discover personalized food recommendations, track your
              meals, and monitor your nutrition progress — all in one place.
            </p>
          </Reveal>
          <Reveal index={3} className="cta-group">
            <button className="btn-flat-primary" onClick={onGetStarted}>
              {isAuthenticated ? 'Go to Dashboard' : 'Get Started'}
            </button>
            <button className="btn-flat-secondary" onClick={() => onSelectSection('search')}>
              Search Foods
            </button>
          </Reveal>
        </main>
        <div style={{ height: '80px' }} />
      </div>

      <section className="nutrition-pulse-section" aria-labelledby="nutrition-pulse-title">
        <Reveal className="pulse-copy" index={0}>
          <span className="features-subtitle">A little inspiration</span>
          <h2 className="features-title" id="nutrition-pulse-title">Find something worth trying.</h2>
          <p className="search-description">
            Discover food ideas, culture, and practical nutrition notes. Nothing here is a prescription.
          </p>
          <div className="pulse-foods discovery-tabs" role="group" aria-label="Choose a discovery">
            {DISCOVERY_ITEMS.map((item) => (
              <button
                key={item.title}
                type="button"
                className={`pulse-food-button ${discovery.title === item.title ? 'selected' : ''}`}
                onClick={() => {
                  setDiscovery(item);
                  setInsightIndex(dailyInsightIndex(item.insights.length));
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </Reveal>
        <Reveal className="pulse-panel discovery-panel" index={1}>
          <div className="discovery-content" key={`${discovery.title}-${insightIndex}`}>
            <div className="pulse-panel-header">
              <span>{discovery.label}</span>
              <strong>{insight.statValue}</strong>
            </div>
            <h3>{insight.headline}</h3>
            <p className="discovery-description">{insight.description}</p>
            <div className="discovery-detail">
              <span>{insight.statLabel}</span>
              <strong>{insight.detail}</strong>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}

const CUISINE_OPTIONS = ['All', 'South Asian', 'East Asian', 'Western', 'Global'] as const;
const DIET_OPTIONS = ['All', 'Vegan', 'Vegetarian', 'Non-Vegetarian'] as const;

const POPULAR_SEARCH_PRESETS = [
  { label: 'Oatmeal', query: 'Oatmeal' },
  { label: 'Momos', query: 'Momos' },
  { label: 'Chowmein', query: 'Chowmein' },
  { label: 'Dal Bhat', query: 'Dal' },
  { label: 'Chicken Breast', query: 'Chicken' },
  { label: 'Tofu', query: 'Tofu' },
  { label: 'Boiled Egg', query: 'Egg' },
  { label: 'Fried Rice', query: 'Rice' },
  { label: 'Pancakes', query: 'Pancake' },
  { label: 'Avocado Toast', query: 'Toast' },
];

function FoodSearch({
  searchQuery,
  onSearchQueryChange,
  onSearch,
  searchResults,
  searched,
  searching,
  searchError,
}: Pick<LandingProps, 'searchQuery' | 'onSearchQueryChange' | 'onSearch' | 'searchResults' | 'searched' | 'searching' | 'searchError'>) {
  const [selectedCuisine, setSelectedCuisine] = useState<string>('All');
  const [selectedDiet, setSelectedDiet] = useState<string>('All');

  const filteredResults = searchResults.filter((food) => {
    const matchesCuisine =
      selectedCuisine === 'All' || food.region.toLowerCase() === selectedCuisine.toLowerCase();

    let matchesDiet = true;
    if (selectedDiet === 'Vegan') {
      matchesDiet = food.is_vegan;
    } else if (selectedDiet === 'Vegetarian') {
      matchesDiet = food.is_vegetarian;
    } else if (selectedDiet === 'Non-Vegetarian') {
      matchesDiet = !food.is_vegetarian;
    }

    return matchesCuisine && matchesDiet;
  });

  const handleFormSubmit = (event: React.FormEvent) => {
    setSelectedCuisine('All');
    setSelectedDiet('All');
    onSearch(event);
  };

  const handlePresetClick = (query: string) => {
    onSearchQueryChange(query);
  };

  return (
    <section className="search-section">
      <div className="search-header">
        <span className="features-subtitle">Nutrient Database</span>
        <h2 className="features-title">Analyze what you eat</h2>
        <p className="search-description">
          Search our comprehensive database to explore calorie breakdowns, macros, and dietary
          categories across authentic regional cuisines.
        </p>
      </div>

      <form onSubmit={handleFormSubmit} className="search-bar-container">
        <input
          type="text"
          className="search-input"
          placeholder="Search food items (e.g. Oatmeal, Chowmein, Momos, Dal Bhat...)"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          aria-label="Search food items"
        />
        <button type="submit" className="btn-flat-primary search-btn" disabled={searching}>
          {searching ? 'Searching…' : 'Search Database'}
        </button>
      </form>

      {/* Quick Search Preset Tags */}
      <div className="search-presets-bar">
        <span className="search-presets-label">Popular:</span>
        <div className="search-presets-chips">
          {POPULAR_SEARCH_PRESETS.map((preset) => (
            <button
              key={preset.query}
              type="button"
              className="search-preset-chip"
              onClick={() => handlePresetClick(preset.query)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {searchError && (
        <div className="search-error-banner" role="alert">
          <span>⚠️</span>
          <span>{searchError}</span>
        </div>
      )}

      {searched ? (
        <div className="results-container">
          {/* Filter chips bar */}
          <div className="search-filters-bar">
            <div className="search-filter-group">
              <span className="search-filter-label">Cuisine:</span>
              <div className="search-filter-chips">
                {CUISINE_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`search-filter-chip ${selectedCuisine === c ? 'active' : ''}`}
                    onClick={() => setSelectedCuisine(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="search-filter-group">
              <span className="search-filter-label">Diet:</span>
              <div className="search-filter-chips">
                {DIET_OPTIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`search-filter-chip ${selectedDiet === d ? 'active' : ''}`}
                    onClick={() => setSelectedDiet(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredResults.length > 0 ? (
            <table className="results-table">
              <thead>
                <tr>
                  <th>Food Item</th>
                  <th>Cuisine</th>
                  <th>Serving Size</th>
                  <th>Category</th>
                  <th>Calories</th>
                  <th>Protein</th>
                  <th>Carbs</th>
                  <th>Fat</th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.map((food) => (
                  <tr key={food.id}>
                    <td className="food-name-cell">{food.name}</td>
                    <td>
                      <span className="cuisine-badge">{food.region}</span>
                    </td>
                    <td>
                      <span className="serving-size-cell">{food.serving_size}</span>
                    </td>
                    <td>
                      <span
                        className={`category-badge category-${
                          food.is_vegan
                            ? 'vegan'
                            : food.is_vegetarian
                            ? 'vegetarian'
                            : 'non-veg'
                        }`}
                        title={
                          food.is_vegan
                            ? 'Vegan: 100% plant-based, suitable for vegetarians'
                            : food.is_vegetarian
                            ? 'Vegetarian: Contains dairy/honey, no meat or seafood'
                            : 'Non-Vegetarian: Contains meat, poultry, or seafood'
                        }
                      >
                        {dietBadge(food)}
                      </span>
                    </td>
                    <td className="calorie-cell">{food.calories} kcal</td>
                    <td>{food.protein}g</td>
                    <td>{food.carbohydrates}g</td>
                    <td>{food.fat}g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : searchResults.length > 0 ? (
            <div className="no-results">
              No items match the &quot;{selectedCuisine}&quot; cuisine and &quot;{selectedDiet}&quot; diet filter.
              <button
                type="button"
                className="btn-filter-reset"
                onClick={() => {
                  setSelectedCuisine('All');
                  setSelectedDiet('All');
                }}
              >
                Clear filters to show all {searchResults.length} results
              </button>
            </div>
          ) : (
            <div className="no-results">
              No food items found matching &quot;{searchQuery}&quot;. Try selecting one of the popular tags above.
            </div>
          )}
        </div>
      ) : (
        <div className="search-placeholder-guide">
          <div className="guide-card">
            <span className="guide-step-tag">Step 1</span>
            <h3>Instant Food Lookup</h3>
            <p>Type any ingredient or dish above to view exact calories, macros, and dietary classifications.</p>
          </div>
          <div className="guide-card">
            <span className="guide-step-tag">Step 2</span>
            <h3>Cuisine Awareness</h3>
            <p>Filter foods across South Asian, East Asian, Western, and Global culinary traditions.</p>
          </div>
          <div className="guide-card">
            <span className="guide-step-tag">Step 3</span>
            <h3>Diet Transparency</h3>
            <p>Precise vegan and vegetarian labeling ensuring every meal fits your nutritional lifestyle.</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Features({
  isAuthenticated,
  onGetStarted,
  onSelectSection,
}: Pick<LandingProps, 'isAuthenticated' | 'onGetStarted' | 'onSelectSection'>) {
  const cards = [
    {
      badge: 'Nutrition',
      heading: 'Personalized Meal Suggestions',
      description:
        'Smart food ideas tailored to your physical stats, daily calorie targets, and preferred regional cuisines.',
    },
    {
      badge: 'Tracking',
      heading: 'Daily Macro & Calorie Tracking',
      description:
        'Log breakfast, lunch, dinner, and snacks with live portion calculations and progress meters towards your health targets.',
    },
    {
      badge: 'Coach',
      heading: 'Personal AI Nutrition Coach',
      description:
        'Chat with an intelligent nutritionist assistant that understands your profile, goals, and today\'s logged meals.',
    },
    {
      badge: 'Cuisines',
      heading: 'Authentic Regional Cuisines',
      description:
        'Explore healthy food choices across South Asian, East Asian, Western, and Global culinary traditions.',
    },
    {
      badge: 'Insights',
      heading: 'Historical Insights & Calendar',
      description:
        'Review past eating habits, track daily calorie balance, and monitor long-term nutritional consistency.',
    },
    {
      badge: 'Transparency',
      heading: 'Transparent Dietary Safety',
      description:
        'Clear, unambiguous badges for Vegan (100% plant-based), Vegetarian, and Non-Vegetarian items.',
    },
  ];

  return (
    <section className="features-section">
      <Reveal className="features-header">
        <span className="features-subtitle">Platform Capabilities</span>
        <h2 className="features-title">Everything you need for sustainable nutrition</h2>
        <p className="search-description">
          Built with proven nutritional principles to support your health and wellness journey.
        </p>
      </Reveal>

      <div className="cards-grid">
        {/* Staggered by position, so the grid resolves left-to-right rather
            than every tile landing at once. */}
        {cards.map((card, index) => (
          <Reveal className="feature-card" key={card.heading} index={index} variant="sm">
            <span className="feature-card-pill">{card.badge}</span>
            <h3 className="card-heading">{card.heading}</h3>
            <p className="card-desc">{card.description}</p>
          </Reveal>
        ))}
      </div>

      {!isAuthenticated && (
        <Reveal className="features-cta-banner">
          <div className="cta-banner-content">
            <h3>Ready to take control of your daily nutrition?</h3>
            <p>Join thousands optimizing their energy, fitness, and vitality with personalized meal intelligence.</p>
          </div>
          <div className="cta-banner-buttons">
            <button className="btn-flat-primary" onClick={onGetStarted}>
              Get Started Free
            </button>
            <button className="btn-flat-secondary" onClick={() => onSelectSection('search')}>
              Explore Food Database
            </button>
          </div>
        </Reveal>
      )}
    </section>
  );
}

export function Landing(props: LandingProps) {
  const { section } = props;
  if (section === 'home') {
    return (
      <Hero
        isAuthenticated={props.isAuthenticated}
        onGetStarted={props.onGetStarted}
        onSelectSection={props.onSelectSection}
      />
    );
  }
  if (section === 'search') return <FoodSearch {...props} />;
  return (
    <Features
      isAuthenticated={props.isAuthenticated}
      onGetStarted={props.onGetStarted}
      onSelectSection={props.onSelectSection}
    />
  );
}
