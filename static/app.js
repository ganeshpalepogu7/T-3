document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const form = document.getElementById('prediction-form');
    const submitBtn = document.getElementById('submit-btn');
    const btnText = submitBtn.querySelector('.btn-text');

    // Theme Selector Logic
    const themeSelect = document.getElementById('theme-select');
    const themes = ['theme-midnight', 'theme-cyberpunk', 'theme-emerald', 'theme-sunset'];
    
    // Check for saved theme
    const savedTheme = localStorage.getItem('selected-theme') || 'theme-midnight';
    setTheme(savedTheme);
    if (themeSelect) {
        themeSelect.value = savedTheme;
        themeSelect.addEventListener('change', (e) => {
            setTheme(e.target.value);
        });
    }

    function setTheme(themeName) {
        themes.forEach(t => document.body.classList.remove(t));
        document.body.classList.add(themeName);
        localStorage.setItem('selected-theme', themeName);
    }
    
    // Sliders
    const ageSlider = document.getElementById('Age');
    const ageVal = document.getElementById('Age-val');
    const creditSlider = document.getElementById('CreditScore');
    const creditVal = document.getElementById('CreditScore-val');
    const tenureSlider = document.getElementById('Tenure');
    const tenureVal = document.getElementById('Tenure-val');
    
    // Sync slider value displays
    ageSlider.addEventListener('input', (e) => ageVal.textContent = `${e.target.value} yrs`);
    creditSlider.addEventListener('input', (e) => creditVal.textContent = e.target.value);
    tenureSlider.addEventListener('input', (e) => tenureVal.textContent = `${e.target.value} yrs`);
    
    // Gauge and verdict elements
    const gaugeFill = document.getElementById('gauge-fill-ring');
    const riskProbability = document.getElementById('risk-probability');
    const riskBadge = document.getElementById('risk-badge-status');
    const badgeText = riskBadge.querySelector('.badge-text');
    const verdictTitle = document.getElementById('risk-verdict-title');
    const verdictDesc = document.getElementById('risk-verdict-description');
    const analysisTime = document.getElementById('analysis-time');
    const reasonsContainer = document.getElementById('reasons-container');

    // Chart variables
    let comparisonChartInstance = null;
    let importanceChartInstance = null;

    // Set initial gauge state
    setGaugeValue(0);

    // Load metrics on load
    loadDashboardMetrics();

    // Form submission
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        // Show loading state
        btnText.textContent = "Analyzing Risk Profile...";
        submitBtn.style.opacity = "0.8";
        submitBtn.disabled = true;

        // Collect inputs
        const formData = new FormData(form);
        const payload = {
            Geography: formData.get('Geography'),
            Gender: formData.get('Gender'),
            Age: parseInt(formData.get('Age')),
            CreditScore: parseInt(formData.get('CreditScore')),
            Balance: parseFloat(formData.get('Balance')),
            EstimatedSalary: parseFloat(formData.get('EstimatedSalary')),
            Tenure: parseInt(formData.get('Tenure')),
            NumOfProducts: parseInt(formData.get('NumOfProducts')),
            HasCrCard: document.getElementById('HasCrCard').checked ? 1 : 0,
            IsActiveMember: document.getElementById('IsActiveMember').checked ? 1 : 0
        };

        try {
            const response = await fetch('/predict', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) throw new Error('Prediction API failed');

            const result = await response.json();
            updatePredictionResults(result);

        } catch (error) {
            console.warn('API connection failed. Running client-side heuristic fallback:', error);
            
            // Heuristic client-side fallback for static environments like Netlify
            let prob = 0.15;
            const reasons = [];
            
            if (payload.Age > 45) {
                prob += 0.25;
                reasons.push({
                    feature: 'Age',
                    impact: 'high',
                    text: `Customer is ${payload.Age} years old. Demographics show a substantial increase in churn rates for customers aged 45 and above.`
                });
            }
            
            if (payload.NumOfProducts >= 3) {
                prob += 0.35;
                reasons.push({
                    feature: 'NumOfProducts',
                    impact: 'high',
                    text: `Customer holds ${payload.NumOfProducts} products. Customers with 3 or more products have an extremely high churn correlation.`
                });
            } else if (payload.NumOfProducts === 1) {
                prob += 0.10;
                reasons.push({
                    feature: 'NumOfProducts',
                    impact: 'medium',
                    text: "Customer holds only 1 product. Holding exactly 2 products correlates with maximum loyalty."
                });
            }
            
            if (payload.IsActiveMember === 0) {
                prob += 0.20;
                reasons.push({
                    feature: 'IsActiveMember',
                    impact: 'high',
                    text: "Account status is inactive. Low transaction activity is a strong indicator of churn risk."
                });
            }
            
            if (payload.Geography === 'Germany') {
                prob += 0.15;
                reasons.push({
                    feature: 'Geography',
                    impact: 'medium',
                    text: "Account is registered in Germany. Historical data indicates German branch customers churn at double the rate of French and Spanish branches."
                });
            }
            
            if (payload.Balance > 100000 && payload.NumOfProducts === 1) {
                prob += 0.10;
                reasons.push({
                    feature: 'Balance',
                    impact: 'medium',
                    text: `Customer has a high balance ($${payload.Balance.toLocaleString()}) with only 1 product, representing a valuable customer with thin service integration.`
                });
            }
            
            if (payload.CreditScore < 500) {
                prob += 0.15;
                reasons.push({
                    feature: 'CreditScore',
                    impact: 'medium',
                    text: `Credit score is low (${payload.CreditScore}). Customers with credit scores below 500 have elevated churn risks.`
                });
            }
            
            // Normalize probability
            prob = Math.max(0.01, Math.min(0.99, prob));
            
            let risk_level = 'Low';
            if (prob >= 0.55) risk_level = 'High';
            else if (prob >= 0.25) risk_level = 'Medium';
            
            if (reasons.length === 0) {
                reasons.push({
                    feature: 'General',
                    impact: 'low',
                    text: "No major high-risk indicators detected. The customer profile shows strong structural stability."
                });
            }
            
            const fallbackResult = {
                churn_probability: prob,
                prediction: prob >= 0.5 ? 1 : 0,
                risk_level: risk_level,
                reasons: reasons,
                input_data: payload,
                is_fallback: true
            };
            
            updatePredictionResults(fallbackResult);
            
            // Add a visual indicator in the description that it's running client-side
            verdictDesc.innerHTML += "<br><br><span style='display: block; font-size: 11px; opacity: 0.8; color: var(--primary); font-weight: 700; letter-spacing: 0.5px;'>⚡ Client-Side Heuristic Fallback Active</span>";
        } finally {
            // Restore button
            btnText.textContent = "Execute Churn Analysis";
            submitBtn.style.opacity = "1";
            submitBtn.disabled = false;
        }
    });

    // Helper: Fetch and render dashboard metrics
    async function loadDashboardMetrics() {
        try {
            const response = await fetch('metrics.json');
            if (!response.ok) throw new Error('Failed to load metrics API');

            const metrics = await response.json();
            
            // 1. Update Header Stats
            document.getElementById('active-model').textContent = metrics.best_model_name;
            const bestModelMetrics = metrics.comparison[metrics.best_model_name];
            document.getElementById('active-f1').textContent = `${(bestModelMetrics.f1 * 100).toFixed(1)}%`;
            document.getElementById('active-acc').textContent = `${(bestModelMetrics.accuracy * 100).toFixed(1)}%`;

            // 2. Update EDA statistics
            const info = metrics.dataset_info;
            document.getElementById('eda-records').textContent = info.total_records.toLocaleString();
            document.getElementById('eda-churn-rate').textContent = `${(info.churn_rate * 100).toFixed(1)}%`;
            document.getElementById('eda-avg-age').textContent = `${info.avg_age.toFixed(1)} yrs`;
            document.getElementById('eda-avg-score').textContent = info.avg_credit_score.toFixed(1);
            document.getElementById('eda-avg-balance').textContent = `$${info.avg_balance.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

            // 3. Render Charts
            renderComparisonChart(metrics.comparison);
            renderImportanceChart(metrics.best_model_feature_importances);

        } catch (error) {
            console.error("Error loading metrics:", error);
        }
    }

    // Helper: Render Model Performance Comparison Chart
    function renderComparisonChart(comparisonData) {
        const ctx = document.getElementById('modelComparisonChart').getContext('2d');
        const models = Object.keys(comparisonData);
        const metrics = ['accuracy', 'precision', 'recall', 'f1', 'auc'];
        const metricLabels = ['Accuracy', 'Precision', 'Recall', 'F1-Score', 'ROC AUC'];
        
        // Colors mapping for models
        const colors = {
            'Logistic Regression': {
                fill: 'rgba(168, 85, 247, 0.4)',
                border: '#a855f7'
            },
            'Random Forest': {
                fill: 'rgba(236, 72, 153, 0.4)',
                border: '#ec4899'
            },
            'Gradient Boosting': {
                fill: 'rgba(99, 102, 241, 0.4)',
                border: '#6366f1'
            }
        };

        const datasets = models.map(model => {
            return {
                label: model,
                data: metrics.map(metric => comparisonData[model][metric]),
                backgroundColor: colors[model]?.fill || 'rgba(255, 255, 255, 0.2)',
                borderColor: colors[model]?.border || '#ffffff',
                borderWidth: 1.5,
                borderRadius: 4
            };
        });

        comparisonChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: metricLabels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: { color: 'rgba(255, 255, 255, 0.6)', font: { family: 'Inter', size: 11 } }
                    },
                    y: {
                        min: 0.0,
                        max: 1.0,
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: { color: 'rgba(255, 255, 255, 0.6)', font: { family: 'Inter', size: 11 } }
                    }
                },
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            color: 'rgba(255, 255, 255, 0.7)',
                            font: { family: 'Outfit', size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.9)',
                        titleFont: { family: 'Outfit', size: 12 },
                        bodyFont: { family: 'Inter', size: 12 },
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1
                    }
                }
            }
        });
    }

    // Helper: Render Feature Importance Chart
    function renderImportanceChart(importanceData) {
        const ctx = document.getElementById('featureImportanceChart').getContext('2d');
        const features = Object.keys(importanceData);
        const weights = Object.values(importanceData);

        // Highlight top predictors with gradient colors, others standard
        const backgroundGradients = ctx.createLinearGradient(0, 0, 400, 0);
        backgroundGradients.addColorStop(0, 'rgba(99, 102, 241, 0.2)');
        backgroundGradients.addColorStop(1, 'rgba(236, 72, 153, 0.6)');

        importanceChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: features,
                datasets: [{
                    label: 'Importance Score',
                    data: weights,
                    backgroundColor: backgroundGradients,
                    borderColor: 'rgba(236, 72, 153, 0.8)',
                    borderWidth: 1.5,
                    borderRadius: 4
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: { color: 'rgba(255, 255, 255, 0.6)', font: { family: 'Inter', size: 11 } }
                    },
                    y: {
                        grid: { display: false },
                        ticks: { color: 'rgba(255, 255, 255, 0.8)', font: { family: 'Inter', size: 11 } }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.9)',
                        titleFont: { family: 'Outfit', size: 12 },
                        bodyFont: { family: 'Inter', size: 12 },
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1
                    }
                }
            }
        });
    }

    // Helper: Animate Radial Gauge Ring
    function setGaugeValue(probability) {
        const circumference = 314.16; // 2 * PI * 50
        const offset = circumference - (probability * circumference);
        gaugeFill.style.strokeDashoffset = offset;
        
        // Color transition
        if (probability < 0.25) {
            gaugeFill.style.stroke = '#10b981'; // Emerald
        } else if (probability < 0.55) {
            gaugeFill.style.stroke = '#f59e0b'; // Amber
        } else {
            gaugeFill.style.stroke = '#ef4444'; // Red
        }
    }

    // Helper: Update UI elements with results of POST prediction
    function updatePredictionResults(result) {
        const prob = result.churn_probability;
        const percentage = Math.round(prob * 100);
        
        // 1. Update Gauge
        riskProbability.textContent = `${percentage}%`;
        setGaugeValue(prob);
        
        // 2. Set Risk Level Classes and Badge Text
        badgeText.textContent = `${result.risk_level} Risk`;
        
        if (result.risk_level === 'Low') {
            riskBadge.className = "risk-badge risk-low";
            verdictTitle.textContent = "Safe Profile Detected";
            verdictDesc.textContent = "This client shows strong loyalty signals. Risk of churn in the near term is minimal. Continue standard service relationships.";
        } else if (result.risk_level === 'Medium') {
            riskBadge.className = "risk-badge risk-medium";
            verdictTitle.textContent = "Elevated Churn Risk";
            verdictDesc.textContent = "The client exhibits moderate risk behavior. Targeted relationship management and customer satisfaction checks are recommended to secure relationship.";
        } else {
            riskBadge.className = "risk-badge risk-high";
            verdictTitle.textContent = "Critical Retention Threat";
            verdictDesc.textContent = "High probability of departure. Urgent proactive engagement required! Offer customized incentives, review product friction points immediately.";
        }

        // 3. Set Analysis Timestamp
        const now = new Date();
        analysisTime.textContent = `Analyzed at: ${now.toLocaleTimeString()}`;

        // 4. Populate Explainable AI (XAI) Reasons
        reasonsContainer.innerHTML = '';
        
        result.reasons.forEach(reason => {
            const reasonCard = document.createElement('div');
            reasonCard.className = 'reason-item';
            
            let impactClass = 'impact-low';
            if (reason.impact === 'high') impactClass = 'impact-high';
            else if (reason.impact === 'medium') impactClass = 'impact-medium';

            reasonCard.innerHTML = `
                <div class="impact-indicator ${impactClass}">${reason.impact} Impact</div>
                <div class="reason-text">${reason.text}</div>
            `;
            
            reasonsContainer.appendChild(reasonCard);
        });
    }
});
