import os
import json
import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, roc_auc_score, confusion_matrix, roc_curve

def train_and_evaluate():
    # 1. Create directories
    os.makedirs('models', exist_ok=True)
    os.makedirs('static', exist_ok=True)
    
    # 2. Load dataset
    csv_path = 'data/Churn_Modelling.csv'
    if not os.path.exists(csv_path):
        raise FileNotFoundError(f"Dataset not found at {csv_path}. Please run download_data.py first.")
        
    df = pd.read_csv(csv_path)
    print(f"Loaded dataset with {df.shape[0]} rows and {df.shape[1]} columns.")
    
    # Calculate some dataset statistics
    total_records = int(df.shape[0])
    churn_count = int(df['Exited'].sum())
    churn_rate = float(churn_count / total_records)
    
    # 3. Separate features and target
    # Drop irrelevant columns
    feature_cols = ['CreditScore', 'Geography', 'Gender', 'Age', 'Tenure', 'Balance', 'NumOfProducts', 'HasCrCard', 'IsActiveMember', 'EstimatedSalary']
    X = df[feature_cols]
    y = df['Exited']
    
    # 4. Split into train and test sets (80/20 split)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    
    # 5. Define preprocessor
    numerical_features = ['CreditScore', 'Age', 'Tenure', 'Balance', 'NumOfProducts', 'EstimatedSalary']
    categorical_features = ['Geography', 'Gender']
    
    preprocessor = ColumnTransformer(
        transformers=[
            ('num', StandardScaler(), numerical_features),
            ('cat', OneHotEncoder(sparse_output=False, handle_unknown='ignore'), categorical_features)
        ],
        remainder='passthrough' # Keeps HasCrCard and IsActiveMember as-is
    )
    
    # Get feature names out for feature importance mapping
    # Fit preprocessor on training data to understand categories
    preprocessor.fit(X_train)
    raw_feature_names = preprocessor.get_feature_names_out()
    
    def clean_feature_name(name):
        if name.startswith('num__'):
            return name[5:]
        elif name.startswith('cat__'):
            return name[5:].replace('_', ': ')
        elif name.startswith('remainder__'):
            return name[11:]
        return name
        
    cleaned_feature_names = [clean_feature_name(name) for name in raw_feature_names]
    
    # 6. Define models to train
    models = {
        'Logistic Regression': LogisticRegression(max_iter=1000, random_state=42),
        'Random Forest': RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1),
        'Gradient Boosting': GradientBoostingClassifier(random_state=42)
    }
    
    results = {
        'best_model_name': '',
        'comparison': {},
        'confusion_matrices': {},
        'roc_curves': {},
        'feature_importances': {},
        'dataset_info': {
            'total_records': total_records,
            'churn_count': churn_count,
            'churn_rate': churn_rate,
            'gender_counts': df['Gender'].value_counts().to_dict(),
            'geography_counts': df['Geography'].value_counts().to_dict(),
            'avg_age': float(df['Age'].mean()),
            'avg_credit_score': float(df['CreditScore'].mean()),
            'avg_balance': float(df['Balance'].mean())
        }
    }
    
    best_score = -1
    best_model_name = ''
    best_pipeline = None
    
    # 7. Train and evaluate each model
    for name, clf in models.items():
        print(f"\nTraining {name}...")
        pipeline = Pipeline(steps=[
            ('preprocessor', preprocessor),
            ('classifier', clf)
        ])
        
        pipeline.fit(X_train, y_train)
        
        # Predict
        y_pred = pipeline.predict(X_test)
        y_prob = pipeline.predict_proba(X_test)[:, 1]
        
        # Calculate metrics
        acc = accuracy_score(y_test, y_pred)
        prec = precision_score(y_test, y_pred)
        rec = recall_score(y_test, y_pred)
        f1 = f1_score(y_test, y_pred)
        auc = roc_auc_score(y_test, y_prob)
        cm = confusion_matrix(y_test, y_pred)
        
        print(f"{name} Metrics:")
        print(f"  Accuracy:  {acc:.4f}")
        print(f"  Precision: {prec:.4f}")
        print(f"  Recall:    {rec:.4f}")
        print(f"  F1 Score:  {f1:.4f}")
        print(f"  ROC AUC:   {auc:.4f}")
        
        results['comparison'][name] = {
            'accuracy': float(acc),
            'precision': float(prec),
            'recall': float(rec),
            'f1': float(f1),
            'auc': float(auc)
        }
        
        # Confusion Matrix
        # [[TN, FP], [FN, TP]]
        results['confusion_matrices'][name] = [
            [int(cm[0][0]), int(cm[0][1])],
            [int(cm[1][0]), int(cm[1][1])]
        ]
        
        # ROC Curve
        fpr, tpr, _ = roc_curve(y_test, y_prob)
        # Downsample ROC curve data points to around 50 points to keep JSON readable and small
        step = max(1, len(fpr) // 50)
        results['roc_curves'][name] = {
            'fpr': fpr[::step].tolist() + [fpr[-1]],
            'tpr': tpr[::step].tolist() + [tpr[-1]],
            'auc': float(auc)
        }
        
        # Feature Importance
        if hasattr(clf, 'feature_importances_'):
            importances = clf.feature_importances_
            feat_imp_dict = {cleaned_feature_names[i]: float(importances[i]) for i in range(len(cleaned_feature_names))}
            # Sort by importance descending
            sorted_feat_imp = dict(sorted(feat_imp_dict.items(), key=lambda item: item[1], reverse=True))
            results['feature_importances'][name] = sorted_feat_imp
        elif hasattr(clf, 'coef_'):
            # For Logistic Regression, use absolute coefficients
            coefs = np.abs(clf.coef_[0])
            # Normalize to sum to 1 to compare with random forest / gradient boosting
            coefs_norm = coefs / np.sum(coefs)
            feat_imp_dict = {cleaned_feature_names[i]: float(coefs_norm[i]) for i in range(len(cleaned_feature_names))}
            sorted_feat_imp = dict(sorted(feat_imp_dict.items(), key=lambda item: item[1], reverse=True))
            results['feature_importances'][name] = sorted_feat_imp
            
        # Select best model based on F1-score (crucial for imbalanced classification like churn)
        # We can also use ROC AUC, but F1 balances precision and recall
        if f1 > best_score:
            best_score = f1
            best_model_name = name
            best_pipeline = pipeline

    results['best_model_name'] = best_model_name
    print(f"\nBest Model identified: {best_model_name} with F1-Score: {best_score:.4f}")
    
    # 8. Save best model pipeline
    model_save_path = 'models/best_model_pipeline.joblib'
    joblib.dump(best_pipeline, model_save_path)
    print(f"Saved best model pipeline to: {model_save_path}")
    
    # Save the feature names and coefficients/importances of the best model specifically for display
    results['best_model_feature_importances'] = results['feature_importances'][best_model_name]
    
    # 9. Save all metrics to JSON for frontend
    metrics_json_path = 'static/metrics.json'
    with open(metrics_json_path, 'w') as f:
        json.dump(results, f, indent=2)
    print(f"Saved training results and comparison metrics to: {metrics_json_path}")

if __name__ == "__main__":
    train_and_evaluate()
