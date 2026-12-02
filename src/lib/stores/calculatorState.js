/**
 * Central state for the user's calculator choices and chart settings.
 *
 * Responsibilities:
 * - Store the active calculator mode.
 * - Store Fast Track and User Driven assumption choices.
 * - Store each chart's independent display settings.
 * - Persist calculator state to sessionStorage.
 * - Restore calculator state when the application initializes.
 *
 * Implementation notes:
 * - Store user/session choices here, not calculated results.
 * - Do not store the source dataset, resolved estimates, chart series,
 *   receipt strings, formatted labels, or spreadsheet column names.
 * - Use an initialization flag so routes can distinguish between
 *   "state has not been restored yet" and "there is no active estimate."
 * - Keep chart display settings independent from one another.
 */
import { trackEvent } from '$lib/utils/analytics.js';
import { writable } from 'svelte/store';
import { assumptionOptions, fastTrackOptions } from '$lib/utils/assumptionOptions.js';

const STORAGE_KEY = 'more-red-ink-calculator-state';

const initialState = {
	mode: null,

	fastTrackChoice: null,

	userDrivenChoices: {
		chinaEstimationApproach: null,
		land: null,
		debtEquitySwaps: null,
		soeNetPayables: null,
		stateInvestmentFunds: null,
		procurementCoverage: null
	},

	historical: {
		unit: 'pct_gdp'
	},

	cumulative: {
		unit: 'pct_gdp',
		showComponents: true,
		scaleTo100: false
	},

	yearSpecific: {
		year: 2019,
		unit: 'pct_gdp',
		showComponents: true,
		scaleTo100: false
	},

	economySpecific: {
		economy: 'China',
		unit: 'pct_gdp',
		showComponents: true,
		scaleTo100: false
	}
};

const getInitialState = () => structuredClone(initialState);

/**
 * sessionStorage, or null when unavailable (browsers blocking site data throw on access).
 */
const getSessionStorage = () => {
	try {
		return typeof sessionStorage === 'undefined' ? null : sessionStorage;
	} catch {
		return null;
	}
};

/**
 * Merge persisted settings with current defaults without allowing null values
 * to overwrite valid defaults.
 */
const mergeWithDefaults = (defaults, persisted = {}) => {
	return Object.fromEntries(
		Object.entries({
			...defaults,
			...persisted
		}).map(([key, value]) => [key, value ?? defaults[key]])
	);
};

/**
 * Check whether a value is one of the configured options.
 */
const isValidOption = (options, value) => {
	return options.some((option) => option.value === value);
};

/**
 * Check whether a single User Driven choice has a valid value.
 */
const isChoiceValid = (key, value) => {
	const assumption = assumptionOptions[key];

	return Boolean(assumption) && isValidOption(assumption.options, value);
};

/**
 * Determine whether the current state represents a complete estimate.
 */
const isEstimateComplete = (state) => {
	if (state.mode === 'fastTrack') {
		return isValidOption(fastTrackOptions.options, state.fastTrackChoice);
	}

	if (state.mode === 'userDriven') {
		return Object.keys(assumptionOptions).every((key) =>
			isChoiceValid(key, state.userDrivenChoices[key])
		);
	}

	return false;
};

const createCalculatorState = () => {
	const { subscribe, set, update } = writable(getInitialState());

	let initialized = false;

	/**
	 * Persist the current calculator state for this browser session.
	 */
	const persistState = (state) => {
		try {
			getSessionStorage()?.setItem(STORAGE_KEY, JSON.stringify(state));
		} catch {
			// Storage is full or blocked; the estimate still works without it.
		}
	};

	subscribe((state) => {
		if (initialized) {
			persistState(state);
		}
	});

	/**
	 * Restore persisted calculator state and complete initialization.
	 */
	const initialize = () => {
		if (initialized) return;

		const storage = getSessionStorage();

		if (storage) {
			const savedState = storage.getItem(STORAGE_KEY);

			if (savedState) {
				try {
					const parsedState = JSON.parse(savedState);
					const defaults = getInitialState();

					set({
						...defaults,
						...parsedState,
						userDrivenChoices: Object.fromEntries(
							Object.keys(defaults.userDrivenChoices).map((key) => [
								key,
								parsedState.userDrivenChoices?.[key] ?? defaults.userDrivenChoices[key]
							])
						),
						historical: mergeWithDefaults(defaults.historical, parsedState.historical),
						cumulative: mergeWithDefaults(defaults.cumulative, parsedState.cumulative),
						yearSpecific: mergeWithDefaults(defaults.yearSpecific, parsedState.yearSpecific),
						economySpecific: mergeWithDefaults(
							defaults.economySpecific,
							parsedState.economySpecific
						)
					});
				} catch {
					storage.removeItem(STORAGE_KEY);
				}
			}
		}

		initialized = true;
	};

	/**
	 * Enter a calculator mode ('fastTrack' or 'userDriven').
	 *
	 * Entering the mode that is already active keeps the current estimate.
	 * Entering a different mode, or starting with no active mode, begins a
	 * new estimate with no assumption choices. Chart display settings are
	 * always preserved.
	 */
	const startMode = (mode) => {
		update((state) => {
			if (state.mode === mode) return state;

			trackEvent('calculator_started', {
				calculator_mode: mode
			});

			return {
				...state,
				mode,
				fastTrackChoice: null,
				userDrivenChoices: getInitialState().userDrivenChoices
			};
		});
	};

	/**
	 * Update a top-level calculator state value.
	 */
	const updateValue = (key, value) => {
		update((state) => {
			if (key === 'fastTrackChoice' && state[key] !== value && value !== null) {
				trackEvent('assumption_selected', {
					calculator_mode: 'fastTrack',
					assumption: 'fastTrackChoice',
					selection: value
				});
			}

			return {
				...state,
				[key]: value
			};
		});
	};

	/**
	 * Update one or more User Driven assumption choices.
	 */
	const updateUserDrivenChoices = (choices) => {
		update((state) => {
			Object.entries(choices).forEach(([key, value]) => {
				if (state.userDrivenChoices[key] !== value && value !== null) {
					trackEvent('assumption_selected', {
						calculator_mode: 'userDriven',
						assumption: key,
						selection: value
					});
				}
			});

			return {
				...state,
				userDrivenChoices: {
					...state.userDrivenChoices,
					...choices
				}
			};
		});
	};

	/**
	 * Update display settings for one chart without affecting the others.
	 */
	const updateChartSettings = (chart, settings) => {
		update((state) => {
			const nextSettings = {
				...state[chart],
				...settings
			};

			if (['cumulative', 'yearSpecific', 'economySpecific'].includes(chart)) {
				if (nextSettings.showComponents === false) {
					nextSettings.scaleTo100 = false;
				}
			}

			Object.entries(settings).forEach(([key]) => {
				if (state[chart][key] !== nextSettings[key]) {
					trackEvent('chart_control_changed', {
						calculator_mode: state.mode,
						chart,
						control: key,
						selection: String(nextSettings[key])
					});
				}
			});

			return {
				...state,
				[chart]: nextSettings
			};
		});
	};

	/**
	 * Reset all chart display settings to their defaults without
	 * changing the active mode or assumption choices.
	 */
	const resetChartSettings = () => {
		const defaults = getInitialState();

		update((state) => ({
			...state,
			historical: defaults.historical,
			cumulative: defaults.cumulative,
			yearSpecific: defaults.yearSpecific,
			economySpecific: defaults.economySpecific
		}));
	};

	/**
	 * Reset calculator choices and chart settings to their initial values.
	 *
	 * Initialization status remains unchanged during a runtime reset.
	 */
	const reset = () => {
		set(getInitialState());

		getSessionStorage()?.removeItem(STORAGE_KEY);
	};

	return {
		subscribe,
		initialize,
		startMode,
		updateValue,
		updateUserDrivenChoices,
		updateChartSettings,
		reset,
		isChoiceValid,
		isEstimateComplete,
		resetChartSettings,

		get initialized() {
			return initialized;
		}
	};
};

export const calculatorState = createCalculatorState();
