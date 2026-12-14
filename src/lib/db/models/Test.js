import mongoose from "mongoose";

const testSchema = new mongoose.Schema(
    {    
        clientId : {type: mongoose.Schema.Types.ObjectId,ref:"Client",required:true},
        // The purification system whose water was tested
        systemId : {type: mongoose.Schema.Types.ObjectId,ref:"PurificationSystem"},
        testResults:
            {
                florideTest: {
                    raw : {type:Number},
                    treated : {type:Number},
                    treatedNotDetected : {type:Boolean}, // the laboratory's "ND": treated is then saved as 0
                    rawFile : {type:String},     // the laboratory's document for each reading
                    treatedFile : {type:String},
                    file : {type:String},        // older tests: one document for both readings
                    date: {type: Date}
                },
                otherTest: [
                    {
                        testId: {type:Number},
                        testName: {type:String},
                        testResult:{type:Number},
                        testFileUrl : {type:String},
                        testDate: {type:Date}
                    }
                ],
            }
    },
    {
        timestamps:true
    }
) 

const Test = mongoose.models?.Test || mongoose.model("Test",testSchema);
export default Test;






