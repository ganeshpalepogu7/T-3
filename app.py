import os
import json
import joblib
import pandas as pd
from flask import Flask, request, jsonify, send_from_directory

app = Flask(__name__, static_folder='static', static_url_path='')

# Load best model pipeline
pipeline_path = 'models/best_model_pipeline.joblib'
pipeline = None

if os.path.exists(pipeline_path):
    try:
        pipeline = joblib.load(pipeline_path)
        print("Successfully loaded model pipeline.")
    except Exception as e:
        print(f"Error loading model pipeline: {e}")
else:
    print("Warning: Model pipeline file not found. Please run train.py first.")

@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

@app.route('/api/metrics', methods=['GET'])
def get_metrics():
    metrics_path = 'static/metrics.json'
    if os.path.exists(metrics_path):
        try:
            with open(metrics_path, 'r') as f:
                data = json.load(f)
            return jsonify(data)
        except Exception as e:
            return jsonify({"error": f"Failed to read metrics: {str(e)}"}), 500
    else:
        return jsonify({"error": "Metrics file not found. Please run train.py first."}), 404

@app.route('/predict', methods=['POST'])
def predict():
    global pipeline
    if pipeline is None:
        # Try loading it again in case it was trained after startup
        if os.path.exists(pipeline_path):
            try:
                pipeline = joblib.load(pipeline_path)
            except Exception as e:
                return jsonify({"error": f"Model pipeline failed to load: {str(e)}"}), 500
        else:
            return jsonify({"error": "Model pipeline not loaded. Train the model first."}), 500

    try:
        data = request.get_json()
        if not data:
            return jsonify({"error": "Missing request body"}), 400

        # Validate and construct pandas DataFrame in exact expected format
        features = pd.DataFrame([{
            'CreditScore': float(data.get('CreditScore', 600)),
            'Geography': str(data.get('Geography', 'France')),
            'Gender': str(data.get('Gender', 'Male')),
            'Age': int(data.get('Age', 40)),
            'Tenure': int(data.get('Tenure', 3)),
            'Balance': float(data.get('Balance', 0.0)),
            'NumOfProducts': int(data.get('NumOfProducts', 1)),
            'HasCrCard': int(data.get('HasCrCard', 1)),
            'IsActiveMember': int(data.get('IsActiveMember', 1)),
            'EstimatedSalary': float(data.get('EstimatedSalary', 100000.0))
        }])

        # Perform prediction
        prob = float(pipeline.predict_proba(features)[0, 1])
        prediction = int(pipeline.predict(features)[0])

        # Map risk level
        if prob >= 0.55:
            risk_level = 'High'
        elif prob >= 0.25:
            risk_level = 'Medium'
        else:
            risk_level = 'Low'

        # Generate Explainable AI (XAI) factors dynamically for this customer
        reasons = []
        
        # Factor 1: Age
        age = features['Age'].iloc[0]
        if age > 45:
            reasons.append({
                'feature': 'Age',
                'impact': 'high',
                'text': f"Customer is {age} years old. Demographics show a substantial increase in churn rates for customers aged 45 and above."
            })
            
        # Factor 2: Number of Products
        num_products = features['NumOfProducts'].iloc[0]
        if num_products >= 3:
            reasons.append({
                'feature': 'NumOfProducts',
                'impact': 'high',
                'text': f"Customer holds {num_products} products. Customers with 3 or more products have an extremely high churn correlation (often due to onboarding complexity or friction)."
            })
        elif num_products == 1:
            reasons.append({
                'feature': 'NumOfProducts',
                'impact': 'medium',
                'text': "Customer holds only 1 product. Holding exactly 2 products correlates with maximum loyalty."
            })
            
        # Factor 3: Membership Activity
        is_active = features['IsActiveMember'].iloc[0]
        if is_active == 0:
            reasons.append({
                'feature': 'IsActiveMember',
                'impact': 'high',
                'text': "Account status is inactive. Low transaction activity and inactive status are strong leading indicators of account abandonment."
            })
            
        # Factor 4: Geography
        geography = features['Geography'].iloc[0]
        if geography == 'Germany':
            reasons.append({
                'feature': 'Geography',
                'impact': 'medium',
                'text': "Account is registered in Germany. Historical data indicates German branch customers churn at double the rate of French and Spanish branches."
            })
            
        # Factor 5: Balance vs Products
        balance = features['Balance'].iloc[0]
        if balance > 100000 and num_products == 1:
            reasons.append({
                'feature': 'Balance',
                'impact': 'medium',
                'text': f"Customer has a high balance (${balance:,.2f}) with only 1 product, representing a valuable customer with thin service integration who is highly susceptible to competitor offers."
            })
            
        # Factor 6: Credit Score
        credit_score = features['CreditScore'].iloc[0]
        if credit_score < 500:
            reasons.append({
                'feature': 'CreditScore',
                'impact': 'medium',
                'text': f"Credit score is low ({int(credit_score)}). Customers with credit scores below 500 have elevated churn risks, potentially due to service limitations or credit constraints."
            })

        if not reasons:
            reasons.append({
                'feature': 'General',
                'impact': 'low',
                'text': "No major high-risk indicators detected. The customer profile shows strong structural stability (active membership, moderate product counts, and standard demographics)."
            })

        return jsonify({
            "churn_probability": prob,
            "prediction": prediction,
            "risk_level": risk_level,
            "reasons": reasons,
            "input_data": data
        })

    except Exception as e:
        return jsonify({"error": f"Prediction error: {str(e)}"}), 500

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5002, debug=True)
